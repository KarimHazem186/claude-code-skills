create table public.orders (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid references auth.users(id),
  customer_name text not null,
  address text not null,
  status text not null default 'assigned' check (status in ('assigned','on_the_way','delivered','cancelled')),
  delivered_at timestamptz,
  created_at timestamptz default now()
);
alter table public.orders enable row level security;
create policy "driver reads own orders" on public.orders for select using (auth.uid() = driver_id);
create policy "driver updates own orders" on public.orders for update using (auth.uid() = driver_id);
