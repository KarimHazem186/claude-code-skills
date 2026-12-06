create table public.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text unique,
  credits int not null default 0
);
alter table public.accounts enable row level security;
create policy "read own account" on public.accounts for select to authenticated
  using (user_id = (select auth.uid()));
