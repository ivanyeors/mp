-- The reads and writes the site makes with a signed-in session or the
-- public key still work: a customer's own row, orders and addresses
-- (lib/shop/customer-addresses.ts, lib/shop/customer-orders.ts,
-- app/[lang]/account/addresses/actions.ts); what the Costings, Inventory,
-- Configure and Analytics pages read through the browser client as Staff;
-- and the public catalog for a visitor.

-- A signed-in customer (A).
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000000a';
do $$
declare
  n int;
  added uuid;
begin
  select count(*) into n from public.customers where auth_user_id = 'aaaaaaaa-0000-4000-8000-00000000000a';
  assert n = 1, 'customer A cannot find their own customers row';
  select count(*) into n from (
    select id, email, first_name, last_name, phone, locale, auth_user_id, total_orders, total_spent, created_at, updated_at
    from public.customers
  ) q;
  assert n = 1, format('customer A reads %s customers rows, not their own one', n);

  -- CUSTOMER_ORDER_COLUMNS and CUSTOMER_ORDER_ITEM_COLUMNS (lib/shop/customer-orders.ts).
  select count(*) into n from (
    select id, order_number, customer_id, email, phone, status, currency,
      subtotal, shipping_amount, tax_amount, discount_amount, total,
      amount_captured, amount_refunded, points_spent, points_discount,
      shipping_address, billing_address, shipping_method_id, coupon_id, coupon_code,
      notes, payment_method, payment_reference, paid_at,
      tracking_number, tracking_url, shipping_courier, shipping_tracking_status,
      shipping_min_days, shipping_max_days, shipped_at, delivered_at, cancelled_at,
      refund_request_status, refund_requested_at, refund_request_note, refund_return_acknowledged_at,
      shopify_order_id, stripe_session_id, locale, created_at, updated_at
    from public.orders
  ) q;
  assert n = 1, format('customer A reads %s orders, not their own one', n);
  select count(*) into n from (
    select id, order_id, variant_id, sku, product_title, variant_title, image_url,
      quantity, returned_quantity, unit_price, total_price,
      customization_id, customization_snapshot, kind, service_key, created_at
    from public.order_items
  ) q;
  assert n = 1, format('customer A reads %s order items, not their own one', n);

  select count(*) into n from (select * from public.customer_addresses) q;
  assert n = 1, format('customer A reads %s addresses, not their own one', n);
  insert into public.customer_addresses (customer_id, recipient, line1, city, postal_code, is_default)
    values ('c000000a-0000-4000-8000-00000000000a', 'Alice', '3 New St', 'Singapore', '300003', false)
    returning id into added;
  update public.customer_addresses set is_default = false
    where customer_id = 'c000000a-0000-4000-8000-00000000000a' and is_default = true and id <> added;
  update public.customer_addresses set is_default = true where id = added;
  get diagnostics n = row_count;
  assert n = 1, 'customer A cannot set their own default address';
  delete from public.customer_addresses where id = added;
  get diagnostics n = row_count;
  assert n = 1, 'customer A cannot delete their own address';

  select count(*) into n from public.products where slug in ('rls-check-active', 'rls-check-draft');
  assert n = 1, format('a signed-in customer reads %s of the fixture products, not the one active product', n);
  select count(*) into n from public.items;
  assert n = 0, 'a customer reads the staff-only items table';
end $$;

-- An active Owner, through the browser client.
set request.jwt.claim.sub = '5aff0000-0000-4000-8000-000000000005';
do $$
declare
  n int;
  q text;
begin
  foreach q in array array[
    'select i.id, p.cost_price, p.msrp from public.items i left join public.item_prices p on p.item_id = i.id where i.is_active',
    'select id, size, kind, default_filling_template_id from public.pillow_products where is_active',
    'select product_id, item_id, quantity from public.bom_lines',
    'select variant, item_id, quantity from public.bolster_bom_lines',
    'select key, kind, product_id, variant, msrp, compare_at_price from public.product_prices',
    'select variant, default_filling_template_id from public.bolster_length_config',
    'select item_id, on_hand from public.inventory_balances',
    'select id, kind, key, name, pillow_kind, pillow_variant, updated_at from public.bom_templates',
    'select l.quantity, i.name from public.bom_template_lines l join public.items i on i.id = l.item_id',
    'select template_id, key from public.bom_template_keys'
  ] loop
    execute format('select count(*) from (%s) q', q) into n;
    assert n >= 1, format('Staff read nothing from: %s', q);
  end loop;
end $$;
reset role;

-- A visitor with the public key.
set role anon;
set request.jwt.claim.sub = '';
do $$
declare
  n int;
  q text;
begin
  select count(*) into n from public.products where slug in ('rls-check-active', 'rls-check-draft');
  assert n = 1, format('anon reads %s of the fixture products, not the one active product', n);
  select count(*) into n from public.categories where slug in ('rls-check-visible', 'rls-check-hidden');
  assert n = 1, format('anon reads %s of the fixture categories, not the one active category', n);
  select count(*) into n from (select id, sku, price, is_active from public.product_variants) q;
  assert n = 1, 'anon cannot read the active variant';
  select count(*) into n from public.product_images;
  assert n = 1, 'anon cannot read product images';
  select count(*) into n from public.product_options;
  assert n = 1, 'anon cannot read product options';
  foreach q in array array[
    'select * from public.faq_categories', 'select * from public.faq_items',
    'select * from public.faq_page_sets', 'select * from public.faq_page_items',
    'select * from public.blog_posts', 'select * from public.partners_page',
    'select * from public.site_settings',
    'select id, name, logo_url, visible from public.partners',
    'select id, slug, base_rate, is_active from public.shipping_methods'
  ] loop
    execute format('select count(*) from (%s) q', q) into n;
  end loop;

  -- Reviews are read on the server since 20261030140000, never with the key.
  begin
    select count(*) into n from public.product_reviews;
    raise exception 'anon reads product_reviews';
  exception when insufficient_privilege then
    null;
  end;
  begin
    select count(*) into n from (select cost_price from public.product_variants) q;
    raise exception 'anon reads a variant''s cost price';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

select 'ok: own customer row, orders and addresses; Staff reads; public catalog';
