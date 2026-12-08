create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null
);

create table memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  role text not null default 'member',
  primary key (user_id, company_id)
);

create table company_documents (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies(id) on delete cascade,
  title text not null,
  body text not null,
  updated_at timestamptz not null default now()
);

alter table companies enable row level security;
alter table memberships enable row level security;
alter table company_documents enable row level security;

create policy "members read own memberships" on memberships for select to authenticated
  using (user_id = auth.uid());
create policy "members read their company docs" on company_documents for select to authenticated
  using (company_id in (select company_id from memberships where user_id = auth.uid()));
