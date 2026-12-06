create table public.products (
  id bigint generated always as identity primary key,
  name text not null,
  price_cents int not null,
  created_at timestamptz not null default now()
);
create table public.reviews (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id),
  rating int not null check (rating between 1 and 5)
);
create table public.inventory (
  product_id bigint primary key references public.products(id),
  stock int not null default 0
);
-- ~4,000 products, ~200k reviews
