create table menu_items (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_en text,
  price_piasters integer not null check (price_piasters > 0),
  available boolean not null default true,
  created_at timestamptz not null default now()
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  table_no integer,
  status text not null default 'new' check (status in ('new', 'preparing', 'served', 'paid', 'cancelled')),
  total_piasters integer not null,
  created_at timestamptz not null default now()
);
create index orders_created_at_idx on orders (created_at desc);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id),
  menu_item_id uuid not null references menu_items (id),
  quantity integer not null check (quantity > 0),
  price_piasters integer not null
);

alter table menu_items enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

create policy "menu is public" on menu_items for select using (true);
