create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null,
  phone text not null,
  avatar_path text,                 -- object path in the 'avatars' storage bucket
  marketing_opt_in boolean not null default false,
  created_at timestamptz default now()
);

create table public.addresses (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  label text,
  city text not null,
  street text not null,
  building text
);

create table public.orders (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  delivery_address text not null,
  total_piastres integer not null,
  invoice_number text unique,
  status text not null default 'pending',
  created_at timestamptz default now()
);

create table public.order_items (
  id bigserial primary key,
  order_id bigint not null references public.orders on delete cascade,
  product_name text not null,
  quantity integer not null,
  unit_price_piastres integer not null
);

alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.orders enable row level security;
create policy "own profile" on public.profiles for all using (id = auth.uid());
create policy "own addresses" on public.addresses for all using (user_id = auth.uid());
create policy "own orders" on public.orders for select using (user_id = auth.uid());

insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true);
