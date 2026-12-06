create table public.products (
  id bigint generated always as identity primary key,
  name text not null,
  price_cents int not null check (price_cents > 0),
  active boolean not null default true
);
alter table public.products enable row level security;
create policy "anyone can read active products" on public.products for select using (active);
