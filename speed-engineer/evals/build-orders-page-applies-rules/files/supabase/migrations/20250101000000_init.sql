create table public.products (
  id bigint generated always as identity primary key,
  name text not null,
  price_cents int not null,
  thumbnail_url text
);
