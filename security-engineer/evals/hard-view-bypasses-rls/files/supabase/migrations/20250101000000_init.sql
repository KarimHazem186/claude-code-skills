create table public.products (
  id bigint generated always as identity primary key,
  name text not null
);
alter table public.products enable row level security;
create policy "public read" on public.products for select using (true);

create table public.orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  product_id bigint not null references public.products(id),
  shipping_address text not null,
  total_cents int not null,
  created_at timestamptz not null default now()
);
create index orders_user_id_created_at_idx on public.orders (user_id, created_at desc);
alter table public.orders enable row level security;
create policy "read own orders" on public.orders for select to authenticated
  using (user_id = (select auth.uid()));
