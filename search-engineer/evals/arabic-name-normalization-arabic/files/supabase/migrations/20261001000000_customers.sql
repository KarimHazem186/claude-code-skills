create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null
);

create table public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  store_id uuid not null references public.stores(id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  full_name text not null,
  phone text not null,
  city text,
  created_at timestamptz not null default now()
);

create index customers_store_created_idx on public.customers (store_id, created_at desc);

alter table public.customers enable row level security;

create policy "staff read own store customers" on public.customers
  for select to authenticated
  using (store_id in (select store_id from public.staff where user_id = auth.uid()));
