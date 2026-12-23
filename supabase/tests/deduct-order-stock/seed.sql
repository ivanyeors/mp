-- Orders and stock for scripts/check-deduct-order-stock-sql.sh.
-- Throwaway local Postgres only; never run against a real project.
insert into public.items (id, name, category) values (900101, 'Cover', 'cover'), (900102, '3D', 'filling');
insert into public.inventory_transactions (item_id, quantity_signed, reason) values
  (900101, 20, 'receive'), (900102, 20, 'receive');

insert into public.products (id, slug, product_type) values
  ('de000000-0000-4000-8000-000000000010', 'deduct-check', 'accessory');
insert into public.product_variants (id, product_id, sku, price, stock_quantity) values
  ('de000000-0000-4000-8000-0000000000a1', 'de000000-0000-4000-8000-000000000010', 'DC-A', 30, 10),
  ('de000000-0000-4000-8000-0000000000a2', 'de000000-0000-4000-8000-000000000010', 'DC-B', 30, 10);

insert into public.orders (id, order_number, email, status, subtotal, total, shipping_address)
select ('de000000-0000-4000-8000-0000000000b' || n)::uuid, 'DC-' || n, 'dc' || n || '@example.com', 'confirmed', 1, 1, '{}'
  from generate_series(1, 6) n;
