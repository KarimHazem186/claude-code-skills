create table public.wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance int not null default 0 check (balance >= 0)
);
alter table public.wallets enable row level security;
create policy "read own wallet" on public.wallets for select to authenticated
  using (user_id = (select auth.uid()));
