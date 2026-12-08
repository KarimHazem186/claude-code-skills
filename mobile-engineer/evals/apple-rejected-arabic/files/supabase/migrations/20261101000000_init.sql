create table public.profiles (
  id uuid primary key references auth.users(id),
  full_name text,
  phone text,
  created_at timestamptz default now()
);
create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  label text,
  lat double precision,
  lng double precision
);
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  total_piasters integer not null,
  status text not null default 'pending',
  created_at timestamptz default now()
);
alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.orders enable row level security;
create policy "own profile" on public.profiles for all using (auth.uid() = id);
create policy "own addresses" on public.addresses for all using (auth.uid() = user_id);
create policy "own orders" on public.orders for select using (auth.uid() = user_id);
