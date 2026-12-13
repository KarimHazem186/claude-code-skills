create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null,
  phone text not null,
  birth_date date,            -- optional, asked on the account page
  created_at timestamptz default now()
);

create table public.addresses (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  governorate text not null,
  city text not null,
  street text not null,
  building text,
  notes text
);

create table public.products (
  id bigserial primary key,
  title text not null,
  price_piastres integer not null,
  image_public_id text,
  is_published boolean default true
);

create table public.orders (
  id bigserial primary key,
  user_id uuid references auth.users on delete set null,
  address_id bigint references public.addresses,
  total_piastres integer not null,
  delivery_fee_piastres integer not null default 0,
  status text not null default 'pending',
  paymob_order_id text,
  created_at timestamptz default now()
);

create table public.order_items (
  id bigserial primary key,
  order_id bigint references public.orders on delete cascade,
  product_id bigint references public.products,
  quantity integer not null,
  unit_price_piastres integer not null
);

alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.orders enable row level security;
create policy "own profile" on public.profiles for all using (id = auth.uid());
create policy "own addresses" on public.addresses for all using (user_id = auth.uid());
create policy "own orders" on public.orders for select using (user_id = auth.uid());
