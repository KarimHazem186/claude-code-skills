create table public.stores (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  owner_id uuid not null references auth.users(id)
);

create table public.categories (
  id serial primary key,
  store_id uuid not null references public.stores(id),
  name text not null
);

create table public.products (
  id bigint generated always as identity primary key,
  store_id uuid not null references public.stores(id),
  category_id int references public.categories(id),
  title text not null,
  title_en text,
  description text,
  price_cents int not null check (price_cents >= 0),
  cost_cents int,
  image_url text,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create index products_store_idx on public.products (store_id);

alter table public.stores enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;

create policy "public read stores" on public.stores for select using (true);
create policy "public read categories" on public.categories for select using (true);
create policy "public read products" on public.products for select using (true);
create policy "owners manage products" on public.products for all to authenticated
  using (store_id in (select id from public.stores where owner_id = auth.uid()))
  with check (store_id in (select id from public.stores where owner_id = auth.uid()));
