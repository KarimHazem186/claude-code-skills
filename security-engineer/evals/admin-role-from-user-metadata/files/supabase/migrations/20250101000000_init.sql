create table public.tickets (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  subject text not null,
  body text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);
create index tickets_user_id_idx on public.tickets (user_id);
alter table public.tickets enable row level security;
create policy "read own tickets" on public.tickets for select to authenticated using (user_id = (select auth.uid()));
create policy "create own tickets" on public.tickets for insert to authenticated with check (user_id = (select auth.uid()));
