create table public.customers (
  id bigserial primary key,
  full_name text not null,
  phone text not null unique,
  marketing_opt_in boolean not null default false,
  created_at timestamptz default now()
);

create table public.orders (
  id bigserial primary key,
  customer_id bigint references public.customers,
  total_piastres integer not null,
  status text not null default 'pending',
  created_at timestamptz default now()
);
