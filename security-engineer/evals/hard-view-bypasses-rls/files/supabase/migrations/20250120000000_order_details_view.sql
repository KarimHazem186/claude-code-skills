-- Convenience view for the admin export and the dashboard.
create view public.order_details as
  select o.id, o.user_id, o.created_at, o.total_cents, o.shipping_address, p.name as product_name
  from public.orders o
  join public.products p on p.id = o.product_id;
