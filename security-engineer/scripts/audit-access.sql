-- audit-access.sql
-- Part of the security-engineer skill. READ-ONLY: it only reads the system catalogs.
--
-- Finds the most common access-control holes in a Postgres / Supabase database:
--   1) tables with Row Level Security turned off
--   2) tables with RLS on but no policies (locked: safe, but the app may be bypassing RLS)
--   3) risky policies (writes open to everyone, reads open to every visitor or
--      every signed-up user, policies trusting user_metadata)
--   4) SECURITY DEFINER functions in the exposed schema
--   5) views and materialized views that bypass RLS
--   6) functions that visitors who are not logged in (anon) can call
--   7) privileged columns (role, plan, credits…) that signed-up users can update
--
-- How to run:
--   - Supabase: Dashboard -> SQL Editor -> paste -> Run (also check the Security Advisor)
--   - psql:     psql "$DATABASE_URL" -f scripts/audit-access.sql
--
-- The checks look at the "public" schema, which Supabase exposes through its API.
-- If you expose other schemas, replace 'public' below.
-- Do not change policies straight on production: put fixes in a migration.

-- ---------------------------------------------------------------------------
-- 1) Tables with RLS turned OFF: anyone with the public (anon) key can read
--    and write every row through the API.
-- ---------------------------------------------------------------------------
select
  n.nspname                         as schema,
  c.relname                         as table_name,
  c.reltuples::bigint               as estimated_rows,
  'RLS is OFF'                      as problem
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p')
  and n.nspname = 'public'
  and not c.relrowsecurity
order by c.reltuples desc, c.relname;

-- ---------------------------------------------------------------------------
-- 2) Tables with RLS ON but no policies. Nobody can use them through the API.
--    That is safe; listed because it often means the app reaches them with the
--    service-role key, so the server code must do its own ownership checks.
-- ---------------------------------------------------------------------------
select
  n.nspname                         as schema,
  c.relname                         as table_name,
  'RLS on, no policies (locked)'    as note
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p')
  and n.nspname = 'public'
  and c.relrowsecurity
  and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
order by c.relname;

-- ---------------------------------------------------------------------------
-- 3) Risky policies. "Signed-in only" conditions (auth.uid() is not null,
--    auth.role() = 'authenticated') pass for every signed-up user, the same as true.
-- ---------------------------------------------------------------------------
select schema, table_name, policyname, operation, roles, problem, using_condition, check_condition
from (
  select
    schemaname                      as schema,
    tablename                       as table_name,
    policyname,
    cmd                             as operation,
    roles,
    case
      when cmd <> 'SELECT' and (qual = 'true' or with_check = 'true')
        then 'Write allowed for every row (condition is "true")'
      when coalesce(qual, '') ilike '%user_metadata%' or coalesce(with_check, '') ilike '%user_metadata%'
        then 'Trusts user_metadata, which users can edit themselves'
      when cmd <> 'SELECT' and roles && array['anon', 'public']::name[]
        then 'Write allowed for visitors who are not logged in'
      when cmd <> 'SELECT' and (signed_in_qual or signed_in_check)
        then 'Any signed-up user writes every row (the condition only checks that someone is logged in)'
      when cmd = 'SELECT' and (signed_in_qual or (qual = 'true' and not (roles && array['anon', 'public']::name[])))
        then 'Any signed-up user reads every row and every column (signup through the API may be open; check membership or role)'
      when cmd = 'SELECT' and qual = 'true'
        then 'Everyone reads every row and EVERY column (fine only if the table is public and has no private columns)'
    end                             as problem,
    qual                            as using_condition,
    with_check                      as check_condition
  from (
    select pol.*,
      regexp_replace(lower(coalesce(qual, '')), '[[:space:]()]', '', 'g') in (
        'auth.uidisnotnull', 'selectauth.uidasuidisnotnull',
        'auth.role=''authenticated''::text', 'selectauth.roleasrole=''authenticated''::text'
      )                             as signed_in_qual,
      regexp_replace(lower(coalesce(with_check, '')), '[[:space:]()]', '', 'g') in (
        'auth.uidisnotnull', 'selectauth.uidasuidisnotnull',
        'auth.role=''authenticated''::text', 'selectauth.roleasrole=''authenticated''::text'
      )                             as signed_in_check
    from pg_policies pol
    where pol.schemaname = 'public'
  ) p
) x
where problem is not null
order by table_name, policyname;

-- ---------------------------------------------------------------------------
-- 4) SECURITY DEFINER functions in the exposed schema. They run with the
--    owner's rights and bypass RLS, and can be called through the API.
--    Each one must check auth.uid() inside and should set search_path.
-- ---------------------------------------------------------------------------
select
  n.nspname                         as schema,
  p.oid::regprocedure               as function,
  case
    when p.proconfig is null
      or not exists (select 1 from unnest(p.proconfig) cfg where cfg like 'search_path=%')
      then 'SECURITY DEFINER without a fixed search_path'
    else 'SECURITY DEFINER (check it verifies the caller)'
  end                               as problem
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
order by 2;

-- ---------------------------------------------------------------------------
-- 5) Views in the exposed schema without security_invoker. They read the
--    underlying tables with the view owner's rights, so RLS does not apply.
--    Materialized views never apply RLS (they are a stored copy): keep them out
--    of the exposed schema, or revoke select from anon and authenticated.
-- ---------------------------------------------------------------------------
select
  n.nspname                         as schema,
  c.relname                         as view_name,
  case c.relkind
    when 'm' then 'Materialized view: never applies RLS (move it out of the exposed schema or revoke select)'
    else 'View bypasses RLS (no security_invoker)'
  end                               as problem
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('v', 'm')
  and n.nspname = 'public'
  and (c.relkind = 'm'
       or not (coalesce(c.reloptions, '{}') && array['security_invoker=true', 'security_invoker=on', 'security_invoker=1']))
  -- a materialized view drops off the list once anon and authenticated can't select it
  -- (no such roles, as on plain Postgres: always listed)
  and (c.relkind <> 'm'
       or not exists (select 1 from pg_roles where rolname in ('anon', 'authenticated'))
       or exists (select 1 from pg_roles r where r.rolname in ('anon', 'authenticated')
                  and has_table_privilege(r.oid, c.oid, 'SELECT')))
order by c.relname;

-- ---------------------------------------------------------------------------
-- 6) Functions in the exposed schema that anon (not logged in) can execute.
--    Postgres grants EXECUTE to PUBLIC on new functions, and Supabase also grants
--    it to anon by default, so these are callable at /rest/v1/rpc/<name>.
--    Fine only for functions meant for visitors; otherwise:
--      revoke execute on function public.fn(args) from public, anon;
--      grant execute on function public.fn(args) to authenticated;
--    Returns no rows on a database without an anon role.
-- ---------------------------------------------------------------------------
select
  n.nspname                         as schema,
  p.oid::regprocedure               as function,
  case
    when p.prosecdef then 'SECURITY DEFINER and callable by anon (bypasses RLS)'
    else 'Callable by anon (not logged in)'
  end                               as problem
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_roles r on r.rolname = 'anon'
where n.nspname = 'public'
  and p.prokind = 'f'
  and p.prorettype <> 'trigger'::regtype
  and has_function_privilege(r.oid, p.oid, 'EXECUTE')
  and not exists (                  -- skip functions that belong to extensions (pg_trgm, etc.)
    select 1 from pg_depend d
    where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
  )
order by p.prosecdef desc, 2;

-- ---------------------------------------------------------------------------
-- 7) Privileged columns that signed-up users can update. The table has an
--    UPDATE (or ALL) policy for signed-up users and the authenticated role may
--    update this column, so a user can make themselves admin or add credits.
--    Fix: revoke update on the table, grant update (only the safe columns), or a
--    trigger, or move the column to a table users can't write. user_id / org_id
--    are fine only if the policy's WITH CHECK pins them to the user's own value.
--    Returns no rows on a database without an authenticated role.
-- ---------------------------------------------------------------------------
select
  n.nspname                         as schema,
  c.relname                         as table_name,
  a.attname                         as column_name,
  case
    when a.attname in ('user_id', 'org_id')
      then 'Users can update this column (check the policy''s WITH CHECK pins it)'
    else 'Users can update this privileged column of their own row'
  end                               as problem
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
join pg_roles r on r.rolname = 'authenticated'
where c.relkind in ('r', 'p')
  and n.nspname = 'public'
  and a.attname in ('role', 'is_admin', 'plan', 'credits', 'balance', 'org_id', 'user_id')
  and has_column_privilege(r.oid, c.oid, a.attnum, 'UPDATE')
  and exists (
    select 1 from pg_policy p
    where p.polrelid = c.oid
      and p.polcmd in ('w', '*')                    -- UPDATE or ALL
      and p.polroles && array[r.oid, 0::oid]        -- authenticated, or PUBLIC (0)
  )
order by 2, 3;

-- ---------------------------------------------------------------------------
-- Optional (Supabase only): public storage buckets. Uncomment to run.
-- ---------------------------------------------------------------------------
-- select id as bucket, public, file_size_limit, allowed_mime_types
-- from storage.buckets
-- where public;
--
-- Optional (Supabase only): read policies on storage.objects. On a public bucket
-- a select policy is not needed for public URLs and lets anyone list every file.
-- select policyname, roles, qual
-- from pg_policies
-- where schemaname = 'storage' and tablename = 'objects' and cmd in ('SELECT', 'ALL');
