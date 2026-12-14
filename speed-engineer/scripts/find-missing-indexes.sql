-- find-missing-indexes.sql
-- Part of the speed-engineer skill. READ-ONLY: it only reads the system catalogs.
--
-- Postgres does NOT index foreign keys automatically. This script lists every
-- foreign key whose columns are not the leading columns of an index, biggest
-- tables first, with a ready "create index" statement for each.
--
-- How to run:
--   - Supabase: Dashboard -> SQL Editor -> paste -> Run
--   - psql:     psql "$DATABASE_URL" -f scripts/find-missing-indexes.sql
--   - Or through a database MCP/CLI, if the user allows it.
--
-- Do NOT run the suggested statements directly. Put the ones you need in a
-- migration file. On big production tables use "create index concurrently"
-- (it must run outside a transaction).

-- ---------------------------------------------------------------------------
-- 1) Foreign keys without a matching index
-- ---------------------------------------------------------------------------
with fk as (
  select
    c.oid                         as constraint_oid,
    c.conname                     as constraint_name,
    c.conrelid                    as table_oid,
    c.conrelid::regclass          as table_name,
    c.confrelid::regclass         as references_table,
    c.conkey                      as fk_attnums
  from pg_constraint c
  join pg_class t     on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where c.contype = 'f'
    and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
    -- Supabase-managed schemas are not yours to index:
    and n.nspname not in ('auth','storage','realtime','supabase_functions','extensions','graphql','graphql_public','pgsodium','vault','net','cron','supabase_migrations')
    -- To check only your own tables: and n.nspname = 'public'
),
fk_cols as (
  select
    fk.constraint_oid,
    string_agg(quote_ident(a.attname), ', ' order by k.ord) as cols_sql,
    string_agg(a.attname, '_' order by k.ord)              as cols_name
  from fk
  cross join lateral unnest(fk.fk_attnums) with ordinality as k(attnum, ord)
  join pg_attribute a
    on a.attrelid = fk.table_oid
   and a.attnum   = k.attnum
  group by fk.constraint_oid
)
select
  fk.table_name,
  fk_cols.cols_sql                                         as fk_columns,
  fk.references_table,
  fk.constraint_name,
  t.reltuples::bigint                                      as estimated_rows,
  pg_size_pretty(pg_total_relation_size(fk.table_oid))     as table_size,
  format(
    'create index if not exists %I on %s (%s);',
    left(t.relname || '_' || fk_cols.cols_name, 59) || '_idx',
    fk.table_name,
    fk_cols.cols_sql
  )                                                        as suggested_index
from fk
join fk_cols    on fk_cols.constraint_oid = fk.constraint_oid
join pg_class t on t.oid = fk.table_oid
where not exists (
  -- An index "covers" the FK when the FK columns are its leading columns
  -- (any order). Partial indexes (with WHERE) do not count.
  select 1
  from pg_index i
  where i.indrelid = fk.table_oid
    and i.indpred is null
    and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(fk.fk_attnums)]
        @> fk.fk_attnums
)
order by pg_total_relation_size(fk.table_oid) desc, fk.table_name::text;

-- ---------------------------------------------------------------------------
-- 2) Tables read mostly by full scans (a hint that an index is missing on a
--    WHERE / ORDER BY / RLS column). Counters are since the last stats reset.
--    Small tables (< 1,000 rows) are skipped: a full scan is fine there.
-- ---------------------------------------------------------------------------
select
  s.schemaname || '.' || s.relname                         as table_name,
  s.n_live_tup                                             as live_rows,
  s.seq_scan,
  s.seq_tup_read                                           as rows_read_by_seq_scans,
  coalesce(s.idx_scan, 0)                                  as idx_scan,
  round(100.0 * s.seq_scan / nullif(s.seq_scan + coalesce(s.idx_scan, 0), 0), 1)
                                                           as seq_scan_pct
from pg_stat_user_tables s
where s.n_live_tup >= 1000
  and s.seq_scan > coalesce(s.idx_scan, 0)
order by s.seq_tup_read desc
limit 20;
