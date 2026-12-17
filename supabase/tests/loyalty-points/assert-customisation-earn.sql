-- A customisation Order earns points exactly as a shop Order does, with no step
-- by Staff or the Customer (owner, 2026-12-17): Pending points once it is paid,
-- an `earn` entry from the daily job once its return window has closed.
-- Asserted against real Postgres with every migration applied
-- (scripts/check-points-customisation-earn-sql.sh). A throwaway local database
-- only, never a real project. Prints one line, `customisation earn ok`.
--
-- Each Order below is the row its path writes, as the vitest tests pin
-- (lib/staff-orders/__tests__/from-result.test.ts, "points";
-- app/api/results/[id]/accept/__tests__/exactly-once.test.ts, "points"):
--   PAY      Staff device, Pay (Payment link), Ship: confirmed, later delivered.
--   INSTORE  Staff device, Pay in-store, Mark as paid, Self-collect handed over:
--            delivered at the paid time, paid outside Stripe.
--   ONLINE   Online, Authorization hold captured: confirmed, not delivered yet.
--   FRESH    Pay, Self-collect handed over 5 days ago: window still open.
--   SHOP     A shop Order of the same amounts, to compare.
--   PARTNER  A partner's customisation, paid by Pay: earns nothing.

\set ON_ERROR_STOP 1
set client_min_messages = error;

insert into site_settings (key, value) values
  ('points_enabled', 'true'),
  ('points_launch_at', (now() - interval '100 days')::text),
  ('points_earn_per_dollar', '1')
on conflict (key) do update set value = excluded.value;

insert into customers (id, email, first_name) values
  ('0c0e0e0e-0000-4000-8000-000000000001', 'ann@assertcustearn.test', 'Ann'),
  ('0c0e0e0e-0000-4000-8000-000000000002', 'pat@assertcustearn.test', 'Pat');
insert into partner_users (email, application_status) values ('pat@assertcustearn.test', 'approved');
insert into points_ledger (customer_id, kind, points, note) values
  ('0c0e0e0e-0000-4000-8000-000000000001', 'adjust', 700, 'fixture');

insert into orders (id, order_number, customer_id, email, status, currency, subtotal, discount_amount, tax_amount, total,
                    shipping_address, paid_at, delivered_at, payment_method, hand_over_on_payment) values
  ('0c0e0e0e-1000-4000-8000-000000000001', 'CE-PAY', '0c0e0e0e-0000-4000-8000-000000000001', 'ann@assertcustearn.test',
   'delivered', 'SGD', 340, 34, 0, 306, '{}', now() - interval '40 days', now() - interval '31 days', 'stripe', false),
  ('0c0e0e0e-1000-4000-8000-000000000002', 'CE-INSTORE', '0c0e0e0e-0000-4000-8000-000000000001', 'ann@assertcustearn.test',
   'delivered', 'SGD', 340, 0, 0, 340, '{}', now() - interval '31 days', now() - interval '31 days', 'bank_transfer', true),
  ('0c0e0e0e-1000-4000-8000-000000000003', 'CE-ONLINE', '0c0e0e0e-0000-4000-8000-000000000001', 'ann@assertcustearn.test',
   'confirmed', 'SGD', 300, 0, 0, 310, '{}', now() - interval '35 days', null, 'stripe', false),
  ('0c0e0e0e-1000-4000-8000-000000000004', 'CE-FRESH', '0c0e0e0e-0000-4000-8000-000000000001', 'ann@assertcustearn.test',
   'delivered', 'SGD', 200, 0, 0, 200, '{}', now() - interval '5 days', now() - interval '5 days', 'stripe', true),
  ('0c0e0e0e-1000-4000-8000-000000000005', 'CE-SHOP', '0c0e0e0e-0000-4000-8000-000000000001', 'ann@assertcustearn.test',
   'delivered', 'SGD', 340, 34, 0, 306, '{}', now() - interval '40 days', now() - interval '31 days', 'stripe', false),
  ('0c0e0e0e-1000-4000-8000-000000000006', 'CE-PARTNER', '0c0e0e0e-0000-4000-8000-000000000002', 'pat@assertcustearn.test',
   'delivered', 'SGD', 340, 0, 0, 340, '{}', now() - interval '40 days', now() - interval '31 days', 'stripe', true);

insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind, customization_snapshot)
select o.id, 'RESULT-M-premium', 'Custom Mpillow M premium', 1, o.subtotal - 40, o.subtotal - 40, 'goods',
       jsonb_build_object('result_id', 'res-' || o.order_number, 'product_type', 'pillow')
  from orders o where o.order_number like 'CE-%' and o.order_number <> 'CE-SHOP';
insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind, service_key)
select o.id, 'SVC', 'Measurement', 1, 40, 40, 'service', (select key from service_prices order by key limit 1)
  from orders o where o.order_number like 'CE-%' and o.order_number <> 'CE-SHOP';
insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind)
select o.id, 'PILLOW', 'Mpillow Premium', 1, 340, 340, 'goods' from orders o where o.order_number = 'CE-SHOP';

create function pg_temp.pending(p_order text) returns integer language sql as $$
  select c.points from points_order_candidates c join orders o on o.id = c.order_id where o.order_number = p_order
$$;
create function pg_temp.earned(p_order text) returns integer language sql as $$
  select l.points from points_ledger l join orders o on o.id = l.order_id where o.order_number = p_order and l.kind = 'earn'
$$;
create function pg_temp.available() returns integer language sql as $$
  select available from points_balance('0c0e0e0e-0000-4000-8000-000000000001')
$$;
create function pg_temp.pending_total() returns integer language sql as $$
  select pending from points_balance('0c0e0e0e-0000-4000-8000-000000000001')
$$;

do $$ begin
  assert pg_temp.pending('CE-PAY') = 306, 'Pay: pending on what was paid for, after the Discount code';
  assert pg_temp.pending('CE-PAY') = pg_temp.pending('CE-SHOP'), 'Pay: the same as a shop Order of the same amounts';
  assert pg_temp.pending('CE-INSTORE') = 340, 'Pay in-store, Mark as paid: pending';
  assert pg_temp.pending('CE-ONLINE') = 300, 'Online hold captured: pending, shipping left out';
  assert (select release_at from points_order_candidates where order_number = 'CE-ONLINE') is null,
    'Online, not delivered: no date yet, as any undelivered Order';
  assert pg_temp.pending('CE-FRESH') = 200, 'a fresh customisation Order is pending';
  assert pg_temp.pending('CE-PARTNER') is null, 'a partner earns nothing';
  assert pg_temp.pending_total() = (select sum(points) from points_order_candidates
                                     where customer_id = '0c0e0e0e-0000-4000-8000-000000000001'),
    'points_balance.pending is the sum of the per-Order list';
  assert pg_temp.pending_total() = 306 + 340 + 300 + 200 + 306, 'pending counts every paid Order';
  assert pg_temp.available() = 700, 'pending points are not in the usable balance';
end $$;

do $$ begin
  assert release_earned_points(now()) = 3, 'the daily job pays the three whose window has closed';
  assert pg_temp.earned('CE-PAY') = 306, 'Pay: earned';
  assert pg_temp.earned('CE-INSTORE') = 340, 'Pay in-store, Mark as paid: earned';
  assert pg_temp.earned('CE-SHOP') = 306, 'shop: earned';
  assert pg_temp.earned('CE-ONLINE') is null, 'Online, undelivered: not yet';
  assert pg_temp.earned('CE-FRESH') is null, 'window still open: not yet';
  assert pg_temp.earned('CE-PARTNER') is null, 'a partner earns nothing';
  assert pg_temp.available() = 700 + 306 + 340 + 306, 'earned points become usable';
  assert pg_temp.pending_total() = 300 + 200, 'and leave the pending figure';
  assert release_earned_points(now()) = 0, 'a second run pays nothing twice';
end $$;

update orders set status = 'delivered', delivered_at = now() - interval '31 days' where order_number = 'CE-ONLINE';
do $$ begin
  assert release_earned_points(now()) = 1, 'Online, once delivered and past its window: paid';
  assert pg_temp.earned('CE-ONLINE') = 300, 'Online: earned';
  assert pg_temp.available() = 700 + 306 + 340 + 306 + 300, 'and usable';
  assert pg_temp.pending_total() = 200, 'only the fresh Order is left pending';
end $$;

select 'customisation earn ok';
