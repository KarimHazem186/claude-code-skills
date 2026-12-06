create table public.invoices (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  customer_name text not null,
  amount_cents int not null,
  status text not null default 'draft',
  created_at timestamptz not null default now()
);
create index invoices_user_id_idx on public.invoices (user_id);
alter table public.invoices enable row level security;
-- no policies: all access goes through the API routes with the admin client
