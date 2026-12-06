create table public.notes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.notes enable row level security;
create policy "insert own notes" on public.notes for insert to authenticated
  with check (user_id = (select auth.uid()));
