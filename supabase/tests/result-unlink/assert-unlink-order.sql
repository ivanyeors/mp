-- Unlink a Result linked by mistake: its Order moves to the earlier email's
-- Customer and the account loses exactly the Points that Order earned it
-- (ADR 0051 (k); .claude/PRD-customer-account-view/issues/02-unlink-result.md).
-- Asserted against real Postgres with every migration applied
-- (scripts/check-result-unlink-sql.sh). A throwaway local database only, never
-- a real project. Prints one line, `result unlink sql ok`.
--
--   JORGE  the account the Results were linked to by mistake
--   GUEST  the email on the Results before the link
--   ROSE   another account, holding little, for the shortfall
--   RELEASED  paid 40 days ago, earned 300, refund took 50 back, 100 points
--             spent on it, one unit named (10) for Jorge's Sleeper Ana
--   PENDING   paid 5 days ago: 200 Pending points, not released
--   MIXED     a customisation and a shop line: never split
--   UNPAID    awaiting payment, 500 points applied
--   ELSEWHERE already on Guest's account
--   SHORT     Rose's: earned 300, she has 40 left
--   KEPT      Jorge's own, earned 100: stays his, and keeps his Milestone
--             progress above zero so a wrong take-back shows

\set ON_ERROR_STOP 1
set client_min_messages = error;

insert into site_settings (key, value) values
  ('points_enabled', 'true'),
  ('points_launch_at', (now() - interval '100 days')::text),
  ('points_earn_per_dollar', '1')
on conflict (key) do update set value = excluded.value;

insert into customers (id, email, first_name) values
  ('0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test', 'Jorge'),
  ('0a1b0000-0000-4000-8000-000000000002', 'guest@assertunlink.test', 'Guest'),
  ('0a1b0000-0000-4000-8000-000000000003', 'rose@assertunlink.test', 'Rose');
insert into customer_sleepers (id, customer_id, name, created_by) values
  ('0a1b0000-5000-4000-8000-000000000001', '0a1b0000-0000-4000-8000-000000000001', 'Ana', 'staff');
insert into points_ledger (customer_id, kind, points, note) values
  ('0a1b0000-0000-4000-8000-000000000001', 'adjust', 1000, 'fixture'),
  ('0a1b0000-0000-4000-8000-000000000003', 'adjust', 40, 'fixture');

insert into orders (id, order_number, customer_id, email, phone, status, currency, subtotal, discount_amount, tax_amount, total,
                    shipping_address, paid_at, delivered_at, payment_method) values
  ('0a1b0000-1000-4000-8000-000000000001', 'UL-RELEASED', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   '+6590000001', 'delivered', 'SGD', 300, 0, 0, 300, '{}', now() - interval '40 days', now() - interval '31 days', 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000002', 'UL-PENDING', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'delivered', 'SGD', 200, 0, 0, 200, '{}', now() - interval '5 days', now() - interval '5 days', 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000003', 'UL-MIXED', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'confirmed', 'SGD', 400, 0, 0, 400, '{}', now() - interval '3 days', null, 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000004', 'UL-UNPAID', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'pending', 'SGD', 300, 5, 0, 295, '{}', null, null, 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000005', 'UL-ELSEWHERE', '0a1b0000-0000-4000-8000-000000000002', 'guest@assertunlink.test',
   null, 'confirmed', 'SGD', 300, 0, 0, 300, '{}', now() - interval '3 days', null, 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000006', 'UL-SHORT', '0a1b0000-0000-4000-8000-000000000003', 'rose@assertunlink.test',
   null, 'delivered', 'SGD', 300, 0, 0, 300, '{}', now() - interval '40 days', now() - interval '31 days', 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000007', 'UL-KEPT', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'delivered', 'SGD', 100, 0, 0, 100, '{}', now() - interval '40 days', now() - interval '31 days', 'stripe');

insert into order_items (id, order_id, sku, product_title, quantity, unit_price, total_price, kind, customization_snapshot) values
  ('0a1b0000-2000-4000-8000-000000000001', '0a1b0000-1000-4000-8000-000000000001', 'RESULT-M-premium', 'Custom Mpillow', 1, 260, 260, 'goods',
   jsonb_build_object('result_id', '0a1b0000-3000-4000-8000-000000000001')),
  ('0a1b0000-2000-4000-8000-000000000002', '0a1b0000-1000-4000-8000-000000000002', 'RESULT-M-basic', 'Custom Mpillow', 1, 200, 200, 'goods',
   jsonb_build_object('result_id', '0a1b0000-3000-4000-8000-000000000002')),
  ('0a1b0000-2000-4000-8000-000000000003', '0a1b0000-1000-4000-8000-000000000003', 'RESULT-M-basic', 'Custom Mpillow', 1, 200, 200, 'goods',
   jsonb_build_object('result_id', '0a1b0000-3000-4000-8000-000000000003')),
  ('0a1b0000-2000-4000-8000-000000000004', '0a1b0000-1000-4000-8000-000000000003', 'PILLOW', 'Mpillow Premium', 1, 200, 200, 'goods', null),
  ('0a1b0000-2000-4000-8000-000000000005', '0a1b0000-1000-4000-8000-000000000004', 'RESULT-M-basic', 'Custom Mpillow', 1, 300, 300, 'goods',
   jsonb_build_object('result_id', '0a1b0000-3000-4000-8000-000000000004')),
  ('0a1b0000-2000-4000-8000-000000000006', '0a1b0000-1000-4000-8000-000000000005', 'RESULT-M-basic', 'Custom Mpillow', 1, 300, 300, 'goods',
   jsonb_build_object('result_id', '0a1b0000-3000-4000-8000-000000000005')),
  ('0a1b0000-2000-4000-8000-000000000007', '0a1b0000-1000-4000-8000-000000000006', 'RESULT-M-basic', 'Custom Mpillow', 1, 300, 300, 'goods',
   jsonb_build_object('result_id', '0a1b0000-3000-4000-8000-000000000006'));
insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind, service_key)
values ('0a1b0000-1000-4000-8000-000000000001', 'SVC', 'Measurement', 1, 40, 40, 'service',
        (select key from service_prices order by key limit 1));

create function pg_temp.available(p_customer text) returns integer language sql as $$
  select available from points_balance(p_customer::uuid)
$$;
create function pg_temp.pending(p_customer text) returns integer language sql as $$
  select pending from points_balance(p_customer::uuid)
$$;
create function pg_temp.unlink(p_order text, p_from text, p_results text[]) returns jsonb language sql as $$
  select unlink_result_order(
    (select id from orders where order_number = p_order), p_from::uuid,
    '0a1b0000-0000-4000-8000-000000000002', ' Guest@AssertUnlink.test ', '+6591112222', p_results::uuid[], 'staff@assertunlink.test')
$$;
create function pg_temp.owner_of(p_order text) returns uuid language sql as $$
  select customer_id from orders where order_number = p_order
$$;
create function pg_temp.entries(p_order text) returns bigint language sql as $$
  select count(*) from points_ledger l join orders o on o.id = l.order_id where o.order_number = p_order
$$;

-- RELEASED: earned, a refund took 50 back, 100 spent, one unit named.
do $$
declare v_named uuid;
begin
  assert release_earned_points(now()) = 3, 'fixture: RELEASED, SHORT and KEPT are released';
  update orders set amount_refunded = 50 where order_number = 'UL-RELEASED';
  assert clawback_points_for_refund('0a1b0000-1000-4000-8000-000000000001', 're_assert_1', 50) = 50, 'fixture: a refund took 50 back';
  insert into points_ledger (customer_id, kind, points, order_id)
  values ('0a1b0000-0000-4000-8000-000000000001', 'spend', -100, '0a1b0000-1000-4000-8000-000000000001');
  insert into points_ledger (customer_id, kind, points, order_id, note)
  values ('0a1b0000-0000-4000-8000-000000000001', 'pillow_named', 10, '0a1b0000-1000-4000-8000-000000000001', 'fixture')
  returning id into v_named;
  insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by, points_ledger_id)
  values ('0a1b0000-2000-4000-8000-000000000001', 1, '0a1b0000-5000-4000-8000-000000000001', 'customer', v_named);
  insert into points_ledger (customer_id, kind, points, order_id)
  values ('0a1b0000-0000-4000-8000-000000000003', 'spend', -260, '0a1b0000-1000-4000-8000-000000000006');
  insert into points_ledger (customer_id, kind, points, order_id)
  values ('0a1b0000-0000-4000-8000-000000000001', 'spend', -500, '0a1b0000-1000-4000-8000-000000000004');
end $$;

do $$
declare
  v_before integer := pg_temp.available('0a1b0000-0000-4000-8000-000000000001');
  v_pending integer := pg_temp.pending('0a1b0000-0000-4000-8000-000000000001');
  v_guest_pending integer := pg_temp.pending('0a1b0000-0000-4000-8000-000000000002');
  v_progress integer := (select earned from points_milestone_progress where customer_id = '0a1b0000-0000-4000-8000-000000000001');
  v_out jsonb;
begin
  assert v_before = 1000 + 300 - 50 - 100 + 10 - 500 + 100, 'fixture: Jorge holds 760';
  assert v_progress = 300 - 50 + 100, 'fixture: Jorge''s Milestone progress is 350';
  v_out := pg_temp.unlink('UL-RELEASED', '0a1b0000-0000-4000-8000-000000000001', array['0a1b0000-3000-4000-8000-000000000001']);
  assert v_out->>'status' = 'moved', 'RELEASED: moved, got ' || v_out::text;
  assert (v_out->>'points_taken')::int = 250 + 10, 'RELEASED: the earn less the refund, and the named unit: ' || v_out::text;
  assert (v_out->>'points_short')::int = 0, 'RELEASED: nothing short';
  assert jsonb_array_length(v_out->'entries') = 2, 'RELEASED: one clawback per entry taken back';
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000001') = v_before - 260,
    'RELEASED: the balance drops by exactly what the Order earned';
  assert pg_temp.pending('0a1b0000-0000-4000-8000-000000000001') = v_pending, 'RELEASED: Pending points untouched';
  assert (select earned from points_milestone_progress where customer_id = '0a1b0000-0000-4000-8000-000000000001') = v_progress - 250,
    'RELEASED: Milestone progress drops by the earn less the refund; a named pillow never moved it, nor does its take-back';
  assert (select count(*) from points_ledger where order_id = '0a1b0000-1000-4000-8000-000000000001' and kind = 'clawback'
           and refund_id like 'unlink:%') = 2, 'RELEASED: two clawback entries, keyed unlink:';
  assert (select count(*) from points_ledger where order_id = '0a1b0000-1000-4000-8000-000000000001' and kind = 'spend') = 1
     and not exists (select 1 from points_ledger where order_id = '0a1b0000-1000-4000-8000-000000000001' and kind = 'spend_release'),
    'RELEASED: points spent on it stay spent';
  assert pg_temp.owner_of('UL-RELEASED') = '0a1b0000-0000-4000-8000-000000000002', 'RELEASED: the Order is Guest''s now';
  assert (select email from orders where order_number = 'UL-RELEASED') = 'guest@assertunlink.test', 'RELEASED: with Guest''s email';
  assert (select phone from orders where order_number = 'UL-RELEASED') = '+6591112222', 'RELEASED: and phone';
  assert not exists (select 1 from points_ledger where customer_id = '0a1b0000-0000-4000-8000-000000000002'),
    'RELEASED: nothing is given to Guest';
  assert pg_temp.pending('0a1b0000-0000-4000-8000-000000000002') = v_guest_pending, 'RELEASED: Guest has nothing pending from it';
  assert (select sleeper_id is null and removed_at is not null and points_ledger_id is not null from order_item_sleepers
           where order_item_id = '0a1b0000-2000-4000-8000-000000000001' and unit = 1),
    'RELEASED: the unit is no longer for Jorge''s Ana, and stays paid';
  assert exists (select 1 from customer_sleepers where id = '0a1b0000-5000-4000-8000-000000000001'),
    'RELEASED: Ana stays on Jorge''s account';
  assert exists (select 1 from order_timeline where order_id = '0a1b0000-1000-4000-8000-000000000001'
                  and event_type = 'customer_moved' and message like '%staff@assertunlink.test%'), 'RELEASED: a timeline line';
end $$;

do $$
declare v_entries bigint := pg_temp.entries('UL-RELEASED');
begin
  assert (pg_temp.unlink('UL-RELEASED', '0a1b0000-0000-4000-8000-000000000001',
          array['0a1b0000-3000-4000-8000-000000000001']))->>'status' = 'order_moved', 'RELEASED: a second unlink is refused';
  update orders set amount_refunded = 150 where order_number = 'UL-RELEASED';
  assert clawback_points_for_refund('0a1b0000-1000-4000-8000-000000000001', 're_assert_2', 100) = 0,
    'RELEASED: a later refund takes nothing more';
  assert pg_temp.entries('UL-RELEASED') = v_entries, 'RELEASED: and writes nothing';
end $$;

-- PENDING: before release, the Pending points are released and taken back at once.
do $$
declare
  v_available integer := pg_temp.available('0a1b0000-0000-4000-8000-000000000001');
  v_pending integer := pg_temp.pending('0a1b0000-0000-4000-8000-000000000001');
  v_guest_pending integer := pg_temp.pending('0a1b0000-0000-4000-8000-000000000002');
  v_out jsonb;
begin
  assert v_pending >= 200, 'fixture: PENDING is pending for Jorge';
  v_out := pg_temp.unlink('UL-PENDING', '0a1b0000-0000-4000-8000-000000000001', array['0a1b0000-3000-4000-8000-000000000002']);
  assert v_out->>'status' = 'moved', 'PENDING: moved, got ' || v_out::text;
  assert (v_out->>'points_taken')::int = 200, 'PENDING: its 200 taken back: ' || v_out::text;
  assert pg_temp.pending('0a1b0000-0000-4000-8000-000000000001') = v_pending - 200, 'PENDING: off Jorge''s pending';
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000001') = v_available, 'PENDING: usable balance as it was';
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000001') + pg_temp.pending('0a1b0000-0000-4000-8000-000000000001')
         = v_available + v_pending - 200, 'PENDING: the account drops by exactly the Order''s points';
  assert pg_temp.owner_of('UL-PENDING') = '0a1b0000-0000-4000-8000-000000000002', 'PENDING: Guest''s Order now';
  assert pg_temp.pending('0a1b0000-0000-4000-8000-000000000002') = v_guest_pending, 'PENDING: nothing pending for Guest from it';
  assert release_earned_points(now() + interval '60 days') = 0, 'PENDING: the daily job never pays it later';
  assert not exists (select 1 from points_ledger where customer_id = '0a1b0000-0000-4000-8000-000000000002'),
    'PENDING: Guest is never given them';
end $$;

-- Refusals: nothing is written.
do $$
declare
  v_entries bigint := (select count(*) from points_ledger);
  v_out jsonb;
begin
  v_out := pg_temp.unlink('UL-MIXED', '0a1b0000-0000-4000-8000-000000000001', array['0a1b0000-3000-4000-8000-000000000003']);
  assert v_out->>'status' = 'other_lines', 'MIXED: an Order with a shop line is never split: ' || v_out::text;
  assert pg_temp.owner_of('UL-MIXED') = '0a1b0000-0000-4000-8000-000000000001', 'MIXED: stays with Jorge';

  v_out := pg_temp.unlink('UL-UNPAID', '0a1b0000-0000-4000-8000-000000000001', array['0a1b0000-3000-4000-8000-000000000004']);
  assert v_out->>'status' = 'points_applied', 'UNPAID: Jorge''s points would pay for Guest''s Order: ' || v_out::text;
  assert pg_temp.owner_of('UL-UNPAID') = '0a1b0000-0000-4000-8000-000000000001', 'UNPAID: stays with Jorge';

  v_out := pg_temp.unlink('UL-ELSEWHERE', '0a1b0000-0000-4000-8000-000000000001', array['0a1b0000-3000-4000-8000-000000000005']);
  assert v_out->>'status' = 'order_moved', 'ELSEWHERE: not on Jorge''s account';

  assert (select count(*) from points_ledger) = v_entries, 'refusals write no points';
  assert not exists (select 1 from order_timeline where order_id in (select id from orders where order_number in
          ('UL-MIXED', 'UL-UNPAID', 'UL-ELSEWHERE'))), 'refusals write no timeline line';
end $$;

do $$
begin
  begin
    perform unlink_result_order('0a1b0000-1000-4000-8000-000000000003', '0a1b0000-0000-4000-8000-000000000001',
      '0a1b0000-0000-4000-8000-000000000002', '  ', null, array['0a1b0000-3000-4000-8000-000000000003']::uuid[], 'x');
    assert false, 'an Order without an email is refused';
  exception when check_violation then null;
  end;
  begin
    perform unlink_result_order('0a1b0000-1000-4000-8000-000000000003', '0a1b0000-0000-4000-8000-000000000001',
      '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test', null, array['0a1b0000-3000-4000-8000-000000000003']::uuid[], 'x');
    assert false, 'moving an Order to the account it is on is refused';
  exception when check_violation then null;
  end;
end $$;

-- SHORT: Rose spent most of it; what she has is taken, the rest noted, never below zero.
do $$
declare v_out jsonb;
begin
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000003') = 40 + 300 - 260, 'fixture: Rose holds 80';
  v_out := unlink_result_order('0a1b0000-1000-4000-8000-000000000006', '0a1b0000-0000-4000-8000-000000000003',
    '0a1b0000-0000-4000-8000-000000000002', 'guest@assertunlink.test', null,
    array['0a1b0000-3000-4000-8000-000000000006']::uuid[], 'staff@assertunlink.test');
  assert (v_out->>'points_taken')::int = 80 and (v_out->>'points_short')::int = 220, 'SHORT: 80 taken, 220 short: ' || v_out::text;
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000003') = 0, 'SHORT: never below zero';
  assert (select note from points_ledger where order_id = '0a1b0000-1000-4000-8000-000000000006' and kind = 'clawback')
         like '%220 not taken back%', 'SHORT: the shortfall is noted on the entry';
  assert (select phone from orders where order_number = 'UL-SHORT') is null, 'SHORT: no phone given, none kept';
end $$;

select 'result unlink sql ok';
