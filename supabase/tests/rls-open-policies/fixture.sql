-- Rows for scripts/check-rls-open-policies-sql.sh, written as postgres after
-- every migration: two customers with a login, an order, an address and a
-- review each side; an active Owner; one row in each table the Admin Panel
-- reads through the session client; and a public catalog row or two.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'a@example.test'),
  ('bbbbbbbb-0000-4000-8000-00000000000b', 'b@example.test'),
  ('5aff0000-0000-4000-8000-000000000005', 'staff@example.test');

insert into public.customers (id, email, first_name, phone, auth_user_id) values
  ('c000000a-0000-4000-8000-00000000000a', 'a@example.test', 'Alice', '+6590000001', 'aaaaaaaa-0000-4000-8000-00000000000a'),
  ('c000000b-0000-4000-8000-00000000000b', 'b@example.test', 'Bob',   '+6590000002', 'bbbbbbbb-0000-4000-8000-00000000000b');

insert into public.orders (id, order_number, customer_id, email, subtotal, total, shipping_address, status) values
  ('0000000a-0000-4000-8000-00000000000a', 'MP-CHECK-A', 'c000000a-0000-4000-8000-00000000000a', 'a@example.test', 100, 100, '{"line1":"1 A St"}', 'confirmed'),
  ('0000000b-0000-4000-8000-00000000000b', 'MP-CHECK-B', 'c000000b-0000-4000-8000-00000000000b', 'b@example.test', 200, 200, '{"line1":"2 B St"}', 'confirmed');
insert into public.order_items (order_id, sku, product_title, quantity, unit_price, total_price) values
  ('0000000a-0000-4000-8000-00000000000a', 'MPB-M', 'Mpillow Basic', 1, 100, 100),
  ('0000000b-0000-4000-8000-00000000000b', 'MPP-M', 'Mpillow Premium', 1, 200, 200);

insert into public.customer_addresses (id, customer_id, recipient, line1, city, postal_code) values
  ('add0000a-0000-4000-8000-00000000000a', 'c000000a-0000-4000-8000-00000000000a', 'Alice', '1 A St', 'Singapore', '100001'),
  ('add0000b-0000-4000-8000-00000000000b', 'c000000b-0000-4000-8000-00000000000b', 'Bob',   '2 B St', 'Singapore', '200002');

insert into public.categories (id, slug, is_active) values
  ('ca700000-0000-4000-8000-000000000001', 'rls-check-visible', true),
  ('ca700000-0000-4000-8000-000000000002', 'rls-check-hidden', false);
insert into public.products (id, slug, status, category_id) values
  ('d0000000-0000-4000-8000-000000000001', 'rls-check-active', 'active', 'ca700000-0000-4000-8000-000000000001'),
  ('d0000000-0000-4000-8000-000000000002', 'rls-check-draft', 'draft', 'ca700000-0000-4000-8000-000000000001');
insert into public.product_variants (product_id, sku, price, cost_price, is_active) values
  ('d0000000-0000-4000-8000-000000000001', 'MPB-M', 100, 40, true);
insert into public.product_images (product_id, url) values
  ('d0000000-0000-4000-8000-000000000001', 'https://example.test/basic.jpg');
insert into public.product_options (product_id, name) values
  ('d0000000-0000-4000-8000-000000000001', 'Size');
insert into public.product_reviews (id, product_id, customer_id, author_name, rating, status) values
  ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'c000000b-0000-4000-8000-00000000000b', 'Bob', 1, 'pending'),
  ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'c000000b-0000-4000-8000-00000000000b', 'Bob', 5, 'approved');

insert into public.admin_users (auth_user_id, email, is_active, role_id)
  select '5aff0000-0000-4000-8000-000000000005', 'staff@example.test', true, id
  from public.admin_roles where key = 'owner';

insert into public.items (id, category, name, size) values (900001, 'filling', 'Check filling', 'M');
insert into public.item_prices (item_id, cost_price, msrp) values (900001, 1, 2);
insert into public.inventory_transactions (id, item_id, quantity_signed, reason) values (900001, 900001, 5, 'receive');
insert into public.bom_lines (id, product_id, item_id, quantity)
  select 900001, id, 900001, 1 from public.pillow_products where kind = 'basic' and size = 'M';
insert into public.bolster_bom_lines (id, item_id, quantity, variant) values (900001, 900001, 1, 'short');
insert into public.product_prices (key, kind, product_id, msrp)
  select 'rls-check-basic-m', 'pillow', id, 100 from public.pillow_products where kind = 'basic' and size = 'M';
insert into public.bom_templates (id, kind, name, key, pillow_kind) values (900001, 'pillow', 'RLS check template', 'rls-check-template', 'basic');
insert into public.bom_template_lines (template_id, item_id, quantity) values (900001, 900001, 1);
insert into public.bom_template_keys (template_id, key) values (900001, 'rls-check-key');
insert into public.bolster_length_config (variant) values ('short') on conflict do nothing;
