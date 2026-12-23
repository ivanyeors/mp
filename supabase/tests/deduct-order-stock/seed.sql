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

-- ADR 0076: a base (900110) and the fillings made from it, and a Neck support.
-- 900113 has 2 of its own; 900111 none; 900114 is at -4.
insert into public.items (id, name, category, alteration_of_item_id) values
  (900110, '6D', 'filling', null), (900111, '6D Home', 'filling', 900110),
  (900113, '6D Fold', 'filling', 900110), (900114, '6D Corner', 'filling', 900110),
  (900115, 'Neck support', 'accessories', null), (900116, 'Cover with a base', 'cover', 900110);
insert into public.inventory_transactions (item_id, quantity_signed, reason) values
  (900110, 10, 'receive'), (900113, 2, 'receive'), (900114, -4, 'sale');
insert into public.orders (id, order_number, email, status, subtotal, total, shipping_address)
select ('de000000-0000-4000-8000-0000000000' || c || n)::uuid, 'DC-' || c || n, 'dc' || c || n || '@example.com', 'confirmed', 1, 1, '{}'
  from unnest(array['c', 'd']) c, generate_series(1, 9) n;
