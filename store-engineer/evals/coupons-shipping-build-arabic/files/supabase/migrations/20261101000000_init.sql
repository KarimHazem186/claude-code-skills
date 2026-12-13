create table categories (
  id   uuid primary key default gen_random_uuid(),
  name text not null
);

create table products (
  id             uuid primary key default gen_random_uuid(),
  category_id    uuid references categories,
  name           text not null,
  sku            text not null unique,
  price_piasters int  not null check (price_piasters >= 0),
  stock          int  not null default 0 check (stock >= 0),
  active         boolean not null default true
);

create table orders (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references auth.users,
  status       text not null default 'pending' check (status in ('pending','confirmed','shipped','delivered','cancelled')),
  subtotal     int not null,
  shipping_fee int not null,
  total        int not null,
  address      text not null,
  phone        text not null,
  created_at   timestamptz not null default now()
);

create table order_items (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references orders,
  product_id uuid not null references products,
  name       text not null,
  unit_price int  not null,
  qty        int  not null check (qty > 0)
);

alter table products enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
create policy "products readable" on products for select using (active);
create policy "own orders" on orders for select using (customer_id = auth.uid());
create policy "own order items" on order_items for select using (exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid()));

-- Places an order for the signed-in customer. Prices come from products, never from the client.
create or replace function place_order(p_lines jsonb, p_address text, p_phone text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer uuid := auth.uid();
  v_order    uuid;
  v_subtotal int := 0;
  v_shipping int := 5000; -- flat 50 EGP
  l          jsonb;
  p          products%rowtype;
  v_rows     int;
begin
  if v_customer is null then raise exception 'unauthorized'; end if;

  insert into orders (customer_id, subtotal, shipping_fee, total, address, phone)
  values (v_customer, 0, v_shipping, 0, p_address, p_phone)
  returning id into v_order;

  for l in select * from jsonb_array_elements(p_lines) loop
    update products set stock = stock - (l->>'qty')::int
     where id = (l->>'product_id')::uuid and active and stock >= (l->>'qty')::int
    returning * into p;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then raise exception 'out_of_stock:%', l->>'product_id'; end if;

    insert into order_items (order_id, product_id, name, unit_price, qty)
    values (v_order, p.id, p.name, p.price_piasters, (l->>'qty')::int);
    v_subtotal := v_subtotal + p.price_piasters * (l->>'qty')::int;
  end loop;

  update orders set subtotal = v_subtotal, total = v_subtotal + v_shipping where id = v_order;
  return v_order;
end $$;

-- Cancels a pending/confirmed order of the signed-in customer and restores stock once.
create or replace function cancel_order(p_order uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_rows int;
begin
  update orders set status = 'cancelled'
   where id = p_order and customer_id = auth.uid() and status in ('pending','confirmed');
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return false; end if;

  update products pr set stock = pr.stock + oi.qty
    from order_items oi where oi.order_id = p_order and oi.product_id = pr.id;
  return true;
end $$;
