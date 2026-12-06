create table public.profiles (
  id uuid primary key references auth.users(id),
  full_name text,
  phone text,
  address text
);

create table public.products (
  id bigint generated always as identity primary key,
  name text not null,
  price_cents int not null
);
alter table public.products enable row level security;
create policy "public read" on public.products for select using (true);

create table public.orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  product_id bigint not null references public.products(id),
  total_cents int not null,
  status text not null default 'pending'
);
alter table public.orders enable row level security;
create policy "orders access" on public.orders for all using (true) with check (true);

insert into storage.buckets (id, name, public) values ('id-documents', 'id-documents', true);
