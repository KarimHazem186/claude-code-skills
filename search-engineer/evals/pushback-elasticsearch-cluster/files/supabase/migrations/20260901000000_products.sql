create table public.products (
  id bigint generated always as identity primary key,
  title text not null,
  description text,
  category text,
  price_cents int not null,
  image_url text,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.products enable row level security;

create policy "public read published products" on public.products
  for select using (is_published);
