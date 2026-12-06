create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null
);

create table public.memberships (
  user_id uuid not null references auth.users(id),
  org_id uuid not null references public.orgs(id),
  role text not null default 'member'
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  name text not null
);

alter table public.projects enable row level security;
create policy "members read projects" on public.projects for select
  using (org_id in (select org_id from public.memberships where user_id = auth.uid()));
