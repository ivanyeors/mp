-- Unlink a Result linked by mistake: the Result goes back as it was, its Order
-- moves to the earlier email's Customer and the account loses exactly the
-- Points that Order earned it, all in one transaction (ADR 0051 (k);
-- .claude/PRD-customer-account-view/issues/02-unlink-result.md).
-- Asserted against real Postgres with every migration applied
-- (scripts/check-result-unlink-sql.sh). A throwaway local database only, never
-- a real project. Prints one line, `result unlink sql ok`.
--
--   JORGE  the account the Results were linked to by mistake
--   GUEST  the email on the Results before the link
--   ROSE   another account, holding little, for the shortfall
--   MAY    the account a Paired build was linked to
--   RELEASED  paid 40 days ago, earned 300, refund took 50 back, 100 points
--             spent on it, one unit named (10) for Jorge's Sleeper Ana
--   PENDING   paid 5 days ago: 200 Pending points, not released, and one
--             unit named (10) for Ana
--   MIXED     a customisation and a shop line: never split
--   UNPAID    awaiting payment, 500 points applied
--   OPEN      awaiting payment, no points: it moves
--   ELSEWHERE already on Guest's account
--   SHORT     Rose's: earned 300, she has 40 left
--   KEPT      Jorge's own, earned 100: stays his, and keeps his Milestone
--             progress above zero so a wrong take-back shows
--   PAIR      May's: one Order for both builds of a Paired build
--   RETURNED, READJUSTED, REVIEWED, ASKED
--             Jorge's, each with a row of his own tied to the Order
--   DRAFT     an unpaid Result with no Order; STUCK one accepted, its Order
--             not made yet; RESERVED one accepted, its Order made and
--             reserved, not captured yet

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
  ('0a1b0000-0000-4000-8000-000000000003', 'rose@assertunlink.test', 'Rose'),
  ('0a1b0000-0000-4000-8000-000000000004', 'may@assertunlink.test', 'May');
insert into customer_sleepers (id, customer_id, name, created_by) values
  ('0a1b0000-5000-4000-8000-000000000001', '0a1b0000-0000-4000-8000-000000000001', 'Ana', 'staff');
insert into points_ledger (customer_id, kind, points, note) values
  ('0a1b0000-0000-4000-8000-000000000001', 'adjust', 1000, 'fixture'),
  ('0a1b0000-0000-4000-8000-000000000003', 'adjust', 40, 'fixture');

insert into orders (id, order_number, customer_id, email, phone, status, currency, subtotal, discount_amount, tax_amount, total,
                    shipping_address, paid_at, delivered_at, payment_method) values
  ('0a1b0000-1000-4000-8000-000000000001', 'UL-RELEASED', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   '+6590000001', 'delivered', 'SGD', 300, 0, 0, 300, '{"recipient": "Ada", "line1": "1 Ada Road"}',
   now() - interval '40 days', now() - interval '31 days', 'stripe'),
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
   null, 'delivered', 'SGD', 100, 0, 0, 100, '{}', now() - interval '40 days', now() - interval '31 days', 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000008', 'UL-PAIR', '0a1b0000-0000-4000-8000-000000000004', 'may@assertunlink.test',
   null, 'delivered', 'SGD', 400, 0, 0, 400, '{}', now() - interval '40 days', now() - interval '31 days', 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000009', 'UL-OPEN', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   '+6590000009', 'pending', 'SGD', 250, 0, 0, 250, '{"recipient": "Ada", "line1": "9 Open Road"}', null, null, 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000010', 'UL-RETURNED', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'confirmed', 'SGD', 200, 0, 0, 200, '{}', now() - interval '3 days', null, 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000011', 'UL-READJUSTED', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'confirmed', 'SGD', 200, 0, 0, 200, '{}', now() - interval '3 days', null, 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000012', 'UL-REVIEWED', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'confirmed', 'SGD', 200, 0, 0, 200, '{}', now() - interval '3 days', null, 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000013', 'UL-ASKED', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'confirmed', 'SGD', 200, 0, 0, 200, '{}', now() - interval '3 days', null, 'stripe'),
  ('0a1b0000-1000-4000-8000-000000000014', 'UL-RESERVED', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test',
   null, 'confirmed', 'SGD', 200, 0, 0, 200, '{}', now(), null, 'stripe');

insert into order_items (id, order_id, sku, product_title, quantity, unit_price, total_price, kind, customization_snapshot)
select ('0a1b0000-2000-4000-8000-0000000000' || n)::uuid, ('0a1b0000-1000-4000-8000-0000000000' || o)::uuid,
       'RESULT-M-basic', 'Custom Mpillow', 1, 200, 200, 'goods',
       jsonb_build_object('result_id', '0a1b0000-3000-4000-8000-0000000000' || n)
  from (values ('01', '01'), ('02', '02'), ('03', '03'), ('05', '04'), ('06', '05'), ('07', '06'), ('08', '08'), ('09', '08'),
               ('10', '09'), ('11', '10'), ('12', '11'), ('13', '12'), ('14', '13'), ('22', '14')) as l(n, o);
insert into order_items (id, order_id, sku, product_title, quantity, unit_price, total_price, kind, customization_snapshot)
values ('0a1b0000-2000-4000-8000-000000000004', '0a1b0000-1000-4000-8000-000000000003', 'PILLOW', 'Mpillow Premium', 1, 200, 200, 'goods', null);
insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind, service_key)
values ('0a1b0000-1000-4000-8000-000000000001', 'SVC', 'Measurement', 1, 40, 40, 'service',
        (select key from service_prices order by key limit 1));

-- Each Result as the link left it: on the account, with its email, the link's
-- marks and whose pillow it is.
insert into mp_config_responses (id, paired_build_id, product_type, status, order_id, customer_id, customer_email, customer_phone, data)
select ('0a1b0000-3000-4000-8000-0000000000' || n)::uuid,
       case when n in ('08', '09') then '0a1b0000-3000-4000-8000-000000000008'::uuid end,
       case when n = '09' then 'bolster' else 'pillow' end,
       s, nullif('0a1b0000-1000-4000-8000-0000000000' || o, '0a1b0000-1000-4000-8000-0000000000')::uuid,
       c::uuid, e, '+6590000000',
       jsonb_build_object('name', 'Ada', 'pillowFor', 'other', 'sleeperId', '0a1b0000-5000-4000-8000-000000000001',
                          'pillowForBy', 'staff', 'linkedEmail', e, 'linkedPhone', '+6590000000')
  from (values
    ('01', '01', 'captured', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('02', '02', 'captured', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('03', '03', 'captured', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('05', '04', 'awaiting_payment', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('06', '05', 'captured', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('07', '06', 'captured', '0a1b0000-0000-4000-8000-000000000003', 'rose@assertunlink.test'),
    ('08', '08', 'captured', '0a1b0000-0000-4000-8000-000000000004', 'may@assertunlink.test'),
    ('09', '08', 'captured', '0a1b0000-0000-4000-8000-000000000004', 'may@assertunlink.test'),
    ('10', '09', 'awaiting_payment', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('11', '10', 'captured', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('12', '11', 'captured', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('13', '12', 'captured', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('14', '13', 'captured', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('20', '', null, '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('21', '', 'accepted', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test'),
    ('22', '14', 'accepted', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test')
  ) as r(n, o, s, c, e);

-- What each Result held before the link, from the Results as they are now.
create function pg_temp.put_back(p_ids text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object(
    'id', m.id,
    'was', jsonb_build_object('status', m.status, 'customer_email', m.customer_email, 'updated_at', m.updated_at),
    'set', jsonb_build_object('customer_id', null, 'customer_email', 'guest@assertunlink.test', 'customer_phone', '+6588887777',
                              'data', m.data - 'pillowFor' - 'sleeperId' - 'pillowForBy' - 'linkedEmail' - 'linkedPhone')))
  from mp_config_responses m where m.id = any (p_ids::uuid[])
$$;
create function pg_temp.r(p_n text) returns text language sql as $$ select '0a1b0000-3000-4000-8000-0000000000' || p_n $$;
create function pg_temp.available(p_customer text) returns integer language sql as $$
  select available from points_balance(p_customer::uuid)
$$;
create function pg_temp.pending(p_customer text) returns integer language sql as $$
  select pending from points_balance(p_customer::uuid)
$$;
create function pg_temp.unlink(p_order text, p_from text, p_results text[]) returns jsonb language sql as $$
  select unlink_result(pg_temp.put_back(p_results), p_from::uuid, (select id from orders where order_number = p_order),
    '0a1b0000-0000-4000-8000-000000000002', ' Guest@AssertUnlink.test ', 'staff@assertunlink.test')
$$;
create function pg_temp.owner_of(p_order text) returns uuid language sql as $$
  select customer_id from orders where order_number = p_order
$$;
create function pg_temp.entries(p_order text) returns bigint language sql as $$
  select count(*) from points_ledger l join orders o on o.id = l.order_id where o.order_number = p_order
$$;
create function pg_temp.result_of(p_n text) returns jsonb language sql as $$
  select to_jsonb(m) - 'updated_at' from mp_config_responses m where id = pg_temp.r(p_n)::uuid
$$;

-- RELEASED: earned, a refund took 50 back, 100 spent, one unit named.
-- PENDING: one unit named. Rose and Jorge spent some.
do $$
declare v_named uuid;
begin
  assert release_earned_points(now()) = 4, 'fixture: RELEASED, SHORT, KEPT and PAIR are released';
  update orders set amount_refunded = 50 where order_number = 'UL-RELEASED';
  assert clawback_points_for_refund('0a1b0000-1000-4000-8000-000000000001', 're_assert_1', 50) = 50, 'fixture: a refund took 50 back';
  insert into points_ledger (customer_id, kind, points, order_id)
  values ('0a1b0000-0000-4000-8000-000000000001', 'spend', -100, '0a1b0000-1000-4000-8000-000000000001');
  insert into points_ledger (customer_id, kind, points, order_id, note)
  values ('0a1b0000-0000-4000-8000-000000000001', 'pillow_named', 10, '0a1b0000-1000-4000-8000-000000000001', 'fixture')
  returning id into v_named;
  insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by, points_ledger_id)
  values ('0a1b0000-2000-4000-8000-000000000001', 1, '0a1b0000-5000-4000-8000-000000000001', 'customer', v_named);
  insert into points_ledger (customer_id, kind, points, order_id, note)
  values ('0a1b0000-0000-4000-8000-000000000001', 'pillow_named', 10, '0a1b0000-1000-4000-8000-000000000002', 'fixture')
  returning id into v_named;
  insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by, points_ledger_id)
  values ('0a1b0000-2000-4000-8000-000000000002', 1, '0a1b0000-5000-4000-8000-000000000001', 'customer', v_named);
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
  assert v_before = 1000 + 300 - 50 - 100 + 10 + 10 - 500 + 100, 'fixture: Jorge holds 770, got ' || v_before;
  assert v_progress = 300 - 50 + 100, 'fixture: Jorge''s Milestone progress is 350';
  v_out := pg_temp.unlink('UL-RELEASED', '0a1b0000-0000-4000-8000-000000000001', array[pg_temp.r('01')]);
  assert v_out->>'status' = 'unlinked', 'RELEASED: unlinked, got ' || v_out::text;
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
  assert (select phone from orders where order_number = 'UL-RELEASED') = '+6590000001', 'RELEASED: its phone stays as it was';
  assert (select shipping_address from orders where order_number = 'UL-RELEASED') = '{"recipient": "Ada", "line1": "1 Ada Road"}'::jsonb,
    'RELEASED: its shipping address stays as it was';
  assert pg_temp.result_of('01') @> jsonb_build_object('customer_id', null, 'customer_email', 'guest@assertunlink.test',
           'customer_phone', '+6588887777', 'data', jsonb_build_object('name', 'Ada'))
     and not (pg_temp.result_of('01')->'data' ?| array['pillowFor', 'sleeperId', 'pillowForBy', 'linkedEmail', 'linkedPhone']),
    'RELEASED: the Result is as it was before the link, marks and all: ' || pg_temp.result_of('01')::text;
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
  update mp_config_responses set customer_id = '0a1b0000-0000-4000-8000-000000000001', customer_email = 'jorge@assertunlink.test'
   where id = pg_temp.r('01')::uuid;
  assert (pg_temp.unlink('UL-RELEASED', '0a1b0000-0000-4000-8000-000000000001', array[pg_temp.r('01')]))->>'status' = 'order_moved',
    'RELEASED: a second unlink is refused: the Order is not Jorge''s';
  update orders set amount_refunded = 150 where order_number = 'UL-RELEASED';
  assert clawback_points_for_refund('0a1b0000-1000-4000-8000-000000000001', 're_assert_2', 100) = 0,
    'RELEASED: a later refund takes nothing more';
  assert pg_temp.entries('UL-RELEASED') = v_entries, 'RELEASED: and writes nothing';
end $$;

-- The once-only key on its own: with the Order moved back by hand, a second
-- unlink takes nothing twice, and the key itself refuses a second entry.
do $$
declare
  v_entries bigint := pg_temp.entries('UL-RELEASED');
  v_before integer := pg_temp.available('0a1b0000-0000-4000-8000-000000000001');
  v_out jsonb;
begin
  update orders set customer_id = '0a1b0000-0000-4000-8000-000000000001', email = 'jorge@assertunlink.test'
   where order_number = 'UL-RELEASED';
  v_out := pg_temp.unlink('UL-RELEASED', '0a1b0000-0000-4000-8000-000000000001', array[pg_temp.r('01')]);
  assert v_out->>'status' = 'unlinked' and (v_out->>'points_taken')::int = 0, 'KEY: moved again, nothing taken twice: ' || v_out::text;
  assert pg_temp.entries('UL-RELEASED') = v_entries, 'KEY: no second clawback';
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000001') = v_before, 'KEY: the balance as it was';
  begin
    insert into points_ledger (customer_id, kind, points, order_id, refund_id)
    select customer_id, 'clawback', -1, order_id, refund_id from points_ledger
     where order_id = '0a1b0000-1000-4000-8000-000000000001' and refund_id like 'unlink:%' limit 1;
    assert false, 'KEY: a second clawback under the same unlink: key is refused';
  exception when unique_violation then null;
  end;
end $$;

-- PENDING: before release, the Pending points are released and taken back at
-- once, with the named unit.
do $$
declare
  v_available integer := pg_temp.available('0a1b0000-0000-4000-8000-000000000001');
  v_pending integer := pg_temp.pending('0a1b0000-0000-4000-8000-000000000001');
  v_guest_pending integer := pg_temp.pending('0a1b0000-0000-4000-8000-000000000002');
  v_progress integer := (select earned from points_milestone_progress where customer_id = '0a1b0000-0000-4000-8000-000000000001');
  v_out jsonb;
begin
  assert v_pending >= 200, 'fixture: PENDING is pending for Jorge';
  v_out := pg_temp.unlink('UL-PENDING', '0a1b0000-0000-4000-8000-000000000001', array[pg_temp.r('02')]);
  assert v_out->>'status' = 'unlinked', 'PENDING: unlinked, got ' || v_out::text;
  assert (v_out->>'points_taken')::int = 200 + 10, 'PENDING: its 200 and the named unit taken back: ' || v_out::text;
  assert pg_temp.pending('0a1b0000-0000-4000-8000-000000000001') = v_pending - 200, 'PENDING: off Jorge''s pending';
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000001') = v_available - 10, 'PENDING: the named unit off his balance';
  assert (select earned from points_milestone_progress where customer_id = '0a1b0000-0000-4000-8000-000000000001') = v_progress,
    'PENDING: Milestone progress as it was';
  assert (select sleeper_id is null and points_ledger_id is not null from order_item_sleepers
           where order_item_id = '0a1b0000-2000-4000-8000-000000000002' and unit = 1), 'PENDING: the named unit is cleared, and stays paid';
  assert pg_temp.owner_of('UL-PENDING') = '0a1b0000-0000-4000-8000-000000000002', 'PENDING: Guest''s Order now';
  assert pg_temp.pending('0a1b0000-0000-4000-8000-000000000002') = v_guest_pending, 'PENDING: nothing pending for Guest from it';
  assert release_earned_points(now() + interval '60 days') = 0, 'PENDING: the daily job never pays it later';
  assert not exists (select 1 from points_ledger where customer_id = '0a1b0000-0000-4000-8000-000000000002'),
    'PENDING: Guest is never given them';
end $$;

-- OPEN: unpaid, no points on it: it moves, and nothing is taken.
do $$
declare
  v_entries bigint := (select count(*) from points_ledger);
  v_out jsonb := pg_temp.unlink('UL-OPEN', '0a1b0000-0000-4000-8000-000000000001', array[pg_temp.r('10')]);
begin
  assert v_out->>'status' = 'unlinked' and (v_out->>'points_taken')::int = 0, 'OPEN: unlinked, nothing taken: ' || v_out::text;
  assert (v_out->>'paid')::boolean = false, 'OPEN: not paid';
  assert pg_temp.owner_of('UL-OPEN') = '0a1b0000-0000-4000-8000-000000000002', 'OPEN: Guest''s Order now';
  assert (select phone = '+6590000009' and shipping_address->>'line1' = '9 Open Road' from orders where order_number = 'UL-OPEN'),
    'OPEN: its phone and address stay';
  assert (select count(*) from points_ledger) = v_entries, 'OPEN: no points written';
  assert pg_temp.result_of('10')->>'customer_email' = 'guest@assertunlink.test', 'OPEN: the Result is put back';
end $$;

-- PAIR: both builds in one call, one Order, both put back.
do $$
declare
  v_earned integer := (select points from points_ledger where order_id = '0a1b0000-1000-4000-8000-000000000008' and kind = 'earn');
  v_out jsonb;
begin
  v_out := pg_temp.unlink('UL-PAIR', '0a1b0000-0000-4000-8000-000000000004', array[pg_temp.r('08')]);
  assert v_out->>'status' = 'other_lines', 'PAIR: one build alone leaves the other''s line, and an Order is never split: ' || v_out::text;
  v_out := pg_temp.unlink('UL-PAIR', '0a1b0000-0000-4000-8000-000000000004', array[pg_temp.r('08'), pg_temp.r('09')]);
  assert v_out->>'status' = 'unlinked', 'PAIR: unlinked, got ' || v_out::text;
  assert (v_out->>'points_taken')::int = v_earned and v_earned > 0, 'PAIR: May loses what it earned: ' || v_out::text;
  assert pg_temp.owner_of('UL-PAIR') = '0a1b0000-0000-4000-8000-000000000002', 'PAIR: Guest''s Order now';
  assert pg_temp.result_of('08')->>'customer_email' = 'guest@assertunlink.test'
     and pg_temp.result_of('09')->>'customer_email' = 'guest@assertunlink.test'
     and pg_temp.result_of('08')->>'customer_id' is null and pg_temp.result_of('09')->>'customer_id' is null,
    'PAIR: both builds are put back';
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000004') = 0, 'PAIR: May holds nothing from it';
end $$;

-- Refusals: nothing is written, Results included.
insert into rma_requests (order_id, customer_id, resolution)
values ('0a1b0000-1000-4000-8000-000000000010', '0a1b0000-0000-4000-8000-000000000001', 'refund');
insert into readjustment_bookings (customer_id, purchase_source, order_item_id, product_label, product_type, complimentary,
                                   complimentary_seq, fee_amount, location_name, start_at, end_at, guest_name, phone, email, status)
values ('0a1b0000-0000-4000-8000-000000000001', 'platform', '0a1b0000-2000-4000-8000-000000000012', 'Custom Mpillow', 'pillow', true,
        1, 0, 'Store', now() + interval '1 day', now() + interval '1 day 1 hour', 'Jorge', '+6590000000', 'jorge@assertunlink.test', 'booked');
insert into products (id, slug) values ('0a1b0000-6000-4000-8000-000000000001', 'assert-unlink');
insert into product_reviews (product_id, customer_id, order_id, author_name, rating)
values ('0a1b0000-6000-4000-8000-000000000001', '0a1b0000-0000-4000-8000-000000000001', '0a1b0000-1000-4000-8000-000000000012', 'Jorge', 5);
insert into customer_review_requests (customer_id, order_id, token_hash)
values ('0a1b0000-0000-4000-8000-000000000001', '0a1b0000-1000-4000-8000-000000000013', 'assert-unlink-token');

do $$
declare
  v_entries bigint := (select count(*) from points_ledger);
  v_results jsonb := (select jsonb_agg(to_jsonb(m) order by id) from mp_config_responses m);
  v_out jsonb;
  v_case record;
begin
  for v_case in select * from (values
      ('UL-MIXED', '03', 'other_lines'),
      ('UL-UNPAID', '05', 'points_applied'),
      ('UL-ELSEWHERE', '06', 'order_moved'),
      ('UL-RETURNED', '11', 'returns'),
      ('UL-READJUSTED', '12', 'readjustments'),
      ('UL-REVIEWED', '13', 'reviews'),
      ('UL-ASKED', '14', 'review_requests')) as c(order_number, result, status)
  loop
    v_out := pg_temp.unlink(v_case.order_number, '0a1b0000-0000-4000-8000-000000000001', array[pg_temp.r(v_case.result)]);
    assert v_out->>'status' = v_case.status, v_case.order_number || ': refused as ' || v_case.status || ', got ' || v_out::text;
  end loop;
  assert pg_temp.owner_of('UL-MIXED') = '0a1b0000-0000-4000-8000-000000000001' and pg_temp.owner_of('UL-UNPAID') = '0a1b0000-0000-4000-8000-000000000001'
     and pg_temp.owner_of('UL-RETURNED') = '0a1b0000-0000-4000-8000-000000000001' and pg_temp.owner_of('UL-READJUSTED') = '0a1b0000-0000-4000-8000-000000000001'
     and pg_temp.owner_of('UL-REVIEWED') = '0a1b0000-0000-4000-8000-000000000001' and pg_temp.owner_of('UL-ASKED') = '0a1b0000-0000-4000-8000-000000000001',
    'refused Orders stay with Jorge';

  v_out := unlink_result(pg_temp.put_back(array[pg_temp.r('21')]), '0a1b0000-0000-4000-8000-000000000001', null, null, null, 'x');
  assert v_out->>'status' = 'accepting', 'STUCK: accepted with no Order yet: its Order is being made for Jorge: ' || v_out::text;
  v_out := pg_temp.unlink('UL-RESERVED', '0a1b0000-0000-4000-8000-000000000001', array[pg_temp.r('22')]);
  assert v_out->>'status' = 'accepting', 'RESERVED: accepted with its Order reserved, not captured yet: still being made: ' || v_out::text;
  assert pg_temp.owner_of('UL-RESERVED') = '0a1b0000-0000-4000-8000-000000000001', 'RESERVED: the Order stays with Jorge';

  v_out := unlink_result(jsonb_set(pg_temp.put_back(array[pg_temp.r('20')]), '{0,was,status}', '"held"'),
                         '0a1b0000-0000-4000-8000-000000000001', null, null, null, 'x');
  assert v_out->>'status' = 'changed', 'DRAFT: its status moved since Staff saw it: ' || v_out::text;
  v_out := unlink_result(jsonb_set(pg_temp.put_back(array[pg_temp.r('20')]), '{0,was,updated_at}', to_jsonb(now() - interval '1 day')),
                         '0a1b0000-0000-4000-8000-000000000001', null, null, null, 'x');
  assert v_out->>'status' = 'changed', 'DRAFT: it changed since Staff saw it: ' || v_out::text;
  v_out := unlink_result(jsonb_set(pg_temp.put_back(array[pg_temp.r('20')]), '{0,was,customer_email}', '"else@assertunlink.test"'),
                         '0a1b0000-0000-4000-8000-000000000001', null, null, null, 'x');
  assert v_out->>'status' = 'changed', 'DRAFT: its email changed since Staff saw it: ' || v_out::text;
  v_out := unlink_result(pg_temp.put_back(array[pg_temp.r('20')]), '0a1b0000-0000-4000-8000-000000000003', null, null, null, 'x');
  assert v_out->>'status' = 'changed', 'DRAFT: it is not on Rose''s account: ' || v_out::text;
  v_out := unlink_result(pg_temp.put_back(array[pg_temp.r('03')]), '0a1b0000-0000-4000-8000-000000000001', null, null, null, 'x');
  assert v_out->>'status' = 'changed', 'MIXED: a Result on an Order is not unlinked without it: ' || v_out::text;

  assert (select count(*) from points_ledger) = v_entries, 'refusals write no points';
  assert (select jsonb_agg(to_jsonb(m) order by id) from mp_config_responses m) = v_results, 'refusals leave every Result as it was';
  assert not exists (select 1 from order_timeline where order_id in (select id from orders where order_number in
          ('UL-MIXED', 'UL-UNPAID', 'UL-ELSEWHERE', 'UL-RETURNED', 'UL-READJUSTED', 'UL-REVIEWED', 'UL-ASKED', 'UL-RESERVED'))),
    'refusals write no timeline line';
end $$;

-- DRAFT: no Order: only the Result goes back.
do $$
declare v_out jsonb := unlink_result(pg_temp.put_back(array[pg_temp.r('20')]), '0a1b0000-0000-4000-8000-000000000001', null, null, null, 'x');
begin
  assert v_out->>'status' = 'unlinked', 'DRAFT: unlinked: ' || v_out::text;
  assert pg_temp.result_of('20') @> '{"customer_id": null, "customer_email": "guest@assertunlink.test", "customer_phone": "+6588887777", "data": {"name": "Ada"}}'
     and not (pg_temp.result_of('20')->'data' ?| array['pillowFor', 'linkedEmail', 'linkedPhone']),
    'DRAFT: as it was: ' || pg_temp.result_of('20')::text;
  assert (pg_temp.unlink(null, '0a1b0000-0000-4000-8000-000000000001', array[pg_temp.r('20')]))->>'status' = 'changed',
    'DRAFT: a second unlink finds it no longer Jorge''s';
end $$;

do $$
begin
  begin
    perform unlink_result(pg_temp.put_back(array[pg_temp.r('03')]), '0a1b0000-0000-4000-8000-000000000001',
      '0a1b0000-1000-4000-8000-000000000003', '0a1b0000-0000-4000-8000-000000000002', '  ', 'x');
    assert false, 'an Order without an email is refused';
  exception when check_violation then null;
  end;
  begin
    perform unlink_result(pg_temp.put_back(array[pg_temp.r('03')]), '0a1b0000-0000-4000-8000-000000000001',
      '0a1b0000-1000-4000-8000-000000000003', '0a1b0000-0000-4000-8000-000000000001', 'jorge@assertunlink.test', 'x');
    assert false, 'moving an Order to the account it is on is refused';
  exception when check_violation then null;
  end;
  begin
    perform unlink_result(jsonb_set(pg_temp.put_back(array[pg_temp.r('03')]), '{0,set,data}', 'null'),
      '0a1b0000-0000-4000-8000-000000000001', null, null, null, 'x');
    assert false, 'a Result is never put back without its answers';
  exception when check_violation then null;
  end;
end $$;

-- SHORT: Rose spent most of it; what she has is taken, the rest noted, never below zero.
do $$
declare v_out jsonb;
begin
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000003') = 40 + 300 - 260, 'fixture: Rose holds 80';
  v_out := pg_temp.unlink('UL-SHORT', '0a1b0000-0000-4000-8000-000000000003', array[pg_temp.r('07')]);
  assert (v_out->>'points_taken')::int = 80 and (v_out->>'points_short')::int = 220, 'SHORT: 80 taken, 220 short: ' || v_out::text;
  assert pg_temp.available('0a1b0000-0000-4000-8000-000000000003') = 0, 'SHORT: never below zero';
  assert (select note from points_ledger where order_id = '0a1b0000-1000-4000-8000-000000000006' and kind = 'clawback')
         like '%220 not taken back%', 'SHORT: the shortfall is noted on the entry';
end $$;

select 'result unlink sql ok';
