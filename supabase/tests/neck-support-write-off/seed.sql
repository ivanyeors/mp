-- A database like live on 2026-12-22: four neck supports with 10, 1, 92 and 96
-- on hand at cost 3, 10, 10 and 10, beside Items the write-off must leave alone
-- and neck supports in the states live does not have today.
-- Throwaway local Postgres only; never run against a real project.
insert into public.items (id, name, category, size, is_active) values
  (900066, 'Cervical Neck Support', 'accessories', 'XS', true),
  (900061, 'Cervical Neck Support', 'accessories', 'S',  true),
  (900062, 'Cervical Neck Support', 'accessories', 'M',  true),
  (900063, 'Cervical Neck Support', 'accessories', 'L',  true),
  -- Neck supports by the same rule: retired, oversold, already at zero, never stocked.
  (900070, 'NECK SUPPORT (old)',    'accessories', 'M',  false),
  (900071, 'cervical insert',       'accessories', 'S',  true),
  (900072, 'Cervical Neck Support', 'accessories', 'XL', true),
  (900073, 'Neck Support Mini',     'accessories', 'XS', true),
  -- Not neck supports: the last two match on name or category alone.
  (900080, '6D+',                   'filling',     'S',  true),
  (900081, '3D',                    'filling',     'L',  true),
  (900082, 'Ear Comfort Pad',       'accessories', null, true),
  (900083, 'Cervical Core',         'filling',     'M',  true),
  (900084, 'Travel Bag',            'accessories', null, true);
insert into public.item_prices (item_id, cost_price) values
  (900066, 3), (900061, 10), (900062, 10), (900063, 10), (900070, 4), (900071, 10), (900080, 5), (900082, 6);
insert into public.inventory_transactions (item_id, quantity_signed, reason, metadata) values
  (900066, 12, 'receive', '{}'), (900066, -2, 'sale', '{"order_id": "a"}'),
  (900061, 1, 'receive', '{}'),
  (900062, 100, 'receive', '{}'), (900062, -8, 'sale', '{"order_id": "a"}'),
  (900063, 100, 'receive', '{}'), (900063, -4, 'sale', '{"order_id": "b"}'),
  (900070, 5, 'receive', '{}'),
  (900071, -3, 'sale', '{"order_id": "b"}'),
  (900072, 7, 'receive', '{}'), (900072, -7, 'sale', '{"order_id": "b"}'),
  (900080, 40, 'receive', '{}'), (900081, 25, 'receive', '{}'), (900082, 17, 'receive', '{}'),
  (900083, 9, 'receive', '{}'), (900084, 6, 'receive', '{}');

-- The shop Variant of a neck support reads its stock from the ledger (variant_stock).
insert into public.products (id, slug, product_type) values
  ('90000000-0000-4000-8000-000000000010', 'cervical-neck-support', 'accessory');
insert into public.product_variants (id, product_id, sku, price, item_id, track_inventory) values
  ('90000000-0000-4000-8000-000000000011', '90000000-0000-4000-8000-000000000010', 'CNS-M', 30, 900062, true);

-- Rows that name a neck support and must not change.
insert into public.bom_templates (id, key, name, kind, role) values (900001, 'M', 'Write-off test', 'pillow', 'filling');
insert into public.filling_template_placements (template_id, section, sub_section, slot, item_id, made_of_item_id) values
  (900001, 'center', 'middle', 1, 900062, null), (900001, 'left', 'front', 1, 900080, null);
insert into public.mp_config_responses (id) values ('90000000-0000-4000-8000-000000000001');
insert into public.result_filling_placements (result_id, section, sub_section, slot, item_id, made_of_item_id) values
  ('90000000-0000-4000-8000-000000000001', 'center', 'middle', 1, 900062, 900080);
insert into public.customers (id, email) values ('90000000-0000-4000-8000-000000000020', 'write-off@example.com');
insert into public.customer_pillows (customer_id, pillow_size, filling_template_id, filling_placements) values
  ('90000000-0000-4000-8000-000000000020', 'M', 900001, '[{"item_id": 900062}]');
insert into public.orders (id, order_number, email, subtotal, total, shipping_address) values
  ('90000000-0000-4000-8000-000000000030', 'WRITE-OFF-1', 'write-off@example.com', 30, 30, '{}');
insert into public.order_items (order_id, variant_id, sku, product_title, quantity, unit_price, total_price) values
  ('90000000-0000-4000-8000-000000000030', '90000000-0000-4000-8000-000000000011', 'CNS-M', 'Cervical Neck Support', 1, 30, 30);
