create table public.categories (
  id serial primary key,
  name text not null
);

create table public.products (
  id bigint generated always as identity primary key,
  category_id int references public.categories(id),
  name text not null,
  description text,
  supplier_sku text,
  price_cents int not null,
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index products_category_idx on public.products (category_id);

alter table public.products enable row level security;

create policy "anyone can read active products" on public.products
  for select to anon, authenticated
  using (is_active);
