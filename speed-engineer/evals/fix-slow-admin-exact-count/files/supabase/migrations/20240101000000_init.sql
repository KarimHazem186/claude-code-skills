create table public.orders (
  id bigint generated always as identity primary key,
  customer_email text not null,
  status text not null default 'pending',
  total_cents int not null,
  created_at timestamptz not null default now()
);
-- ~3,000,000 rows in production, about 8,000 new orders a day
