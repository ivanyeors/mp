-- Points on the pay page of an in-person Order (ADR 0066; issue
-- .claude/PRD-in-person-customisation-payment/issues/06-points-on-the-pay-page.md),
-- asserted against real Postgres with every migration applied
-- (scripts/check-in-person-points-sql.sh). A throwaway local database only,
-- never a real project. Prints one line, `in-person points ok`.

\set ON_ERROR_STOP 1
set client_min_messages = error;
create extension if not exists dblink;

insert into site_settings (key, value) values
  ('points_enabled', 'true'),
  ('points_launch_at', (now() - interval '100 days')::text),
  ('points_min_redeem', '500'),
  ('points_max_share', '0.5')
on conflict (key) do update set value = excluded.value;
delete from site_settings where key = 'points_in_person_notice_at';

insert into customers (id, email, first_name) values
  ('06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'Ann'),
  ('06060606-0000-4000-8000-000000000002', 'bo@assertinperson.test', 'Bo');
insert into points_ledger (customer_id, kind, points, note) values
  ('06060606-0000-4000-8000-000000000001', 'adjust', 20000, 'fixture'),
  ('06060606-0000-4000-8000-000000000002', 'adjust', 20000, 'fixture');

-- A: in-person, S$260 build + S$40 Service fee, link live.
-- S: a shop Order (no link, no Result). P: in-person, paid. X: in-person, link
-- expired. G: in-person, cancelled later. E: in-person, 3 days old, link
-- live. F: in-person, 3 days old, link expired but not cancelled yet (a
-- Checkout opened before it expired may still be paid). H: in-person, payment
-- failed, link live. T: in-person with 9% GST exclusive.
insert into orders (id, order_number, customer_id, email, status, currency, subtotal, discount_amount, tax_amount, total, shipping_address, paid_at, created_at) values
  ('06060606-1000-4000-8000-00000000000a', 'IPP-A', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'pending', 'SGD', 300, 0, 0, 300, '{}', null, now()),
  ('06060606-1000-4000-8000-00000000000b', 'IPP-S', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'pending', 'SGD', 300, 0, 0, 300, '{}', null, now()),
  ('06060606-1000-4000-8000-00000000000c', 'IPP-P', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'confirmed', 'SGD', 300, 0, 0, 300, '{}', now(), now()),
  ('06060606-1000-4000-8000-00000000000d', 'IPP-X', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'pending', 'SGD', 300, 0, 0, 300, '{}', null, now()),
  ('06060606-1000-4000-8000-00000000000e', 'IPP-G', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'pending', 'SGD', 300, 0, 0, 300, '{}', null, now()),
  ('06060606-1000-4000-8000-00000000000f', 'IPP-E', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'pending', 'SGD', 300, 0, 0, 300, '{}', null, now() - interval '3 days'),
  ('06060606-1000-4000-8000-000000000010', 'IPP-F', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'pending', 'SGD', 300, 10, 0, 290, '{}', null, now() - interval '3 days'),
  ('06060606-1000-4000-8000-000000000011', 'IPP-H', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'pending', 'SGD', 300, 0, 0, 300, '{}', null, now()),
  ('06060606-1000-4000-8000-000000000012', 'IPP-T', '06060606-0000-4000-8000-000000000002', 'bo@assertinperson.test', 'pending', 'SGD', 200, 0, 18, 218, '{}', null, now());

insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind, customization_snapshot)
select o.id, 'RESULT-M-premium', 'Custom Mpillow M premium', 1, o.subtotal - case when o.id = '06060606-1000-4000-8000-000000000012' then 0 else 40 end,
       o.subtotal - case when o.id = '06060606-1000-4000-8000-000000000012' then 0 else 40 end, 'goods',
       case when o.order_number = 'IPP-S' then null else jsonb_build_object('result_id', 'res-' || o.order_number) end
  from orders o where o.order_number like 'IPP-%';
insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind, service_key)
select o.id, 'SVC', 'Measurement service', 1, 40, 40, 'service', (select key from service_prices order by key limit 1)
  from orders o where o.order_number like 'IPP-%' and o.order_number <> 'IPP-T';

insert into order_payment_links (order_id, expires_at)
select id, case when order_number in ('IPP-X', 'IPP-F') then now() - interval '1 hour' else now() + interval '7 days' end
  from orders where order_number like 'IPP-%' and order_number <> 'IPP-S';

create function pg_temp.apply(p_order text, p_customer text, p_points integer, p_tax numeric, p_total numeric)
returns text language sql as $$
  select apply_order_points(o.id, p_customer::uuid, p_points, o.total, o.stripe_session_id, p_tax, p_total)
    from orders o where o.order_number = p_order
$$;
create function pg_temp.remove(p_order text, p_customer text, p_tax numeric, p_total numeric)
returns text language sql as $$
  select remove_order_points(o.id, p_customer::uuid, o.total, o.stripe_session_id, p_tax, p_total)
    from orders o where o.order_number = p_order
$$;
create function pg_temp.balance(p_customer text) returns integer language sql as $$
  select coalesce(sum(points), 0)::integer from points_ledger where customer_id = p_customer::uuid
$$;


do $$ begin
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'not_yet',
    'refused while the notice date is unset';
end $$;
insert into site_settings (key, value) values ('points_in_person_notice_at', (now() - interval '28 days')::date::text);
do $$ begin
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'not_yet',
    'refused before 30 days from the notice';
end $$;
update site_settings set value = '2026-02-31' where key = 'points_in_person_notice_at';
do $$ begin
  assert in_person_points_from() is null, 'an impossible day reads as off, not an error';
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'not_yet',
    'refused, not raised, while the notice is an impossible day';
end $$;
update site_settings set value = '2026-1-5' where key = 'points_in_person_notice_at';
do $$ begin
  assert in_person_points_from() is null, 'a malformed day reads as off';
end $$;
update site_settings set value = (now() - interval '31 days')::date::text where key = 'points_in_person_notice_at';

do $$ begin
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000002', 1000, 0, 290) = 'owner', 'another account is refused';
  assert pg_temp.apply('IPP-S', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'order', 'a shop Order is refused';
  assert pg_temp.apply('IPP-P', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'paid', 'a paid Order is refused';
  assert pg_temp.apply('IPP-X', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'expired', 'an expired link is refused';
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000001', 13100, 0, 169) = 'cap',
    'the cap leaves Service fee lines out: 50% of S$260 is S$130';
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000001', 1000, 0, 300) = 'reprice', 'the total must fall by the points';
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000001', 400, 0, 296) = 'minimum', 'below the minimum';
  assert (select count(*) from points_ledger where order_id = '06060606-1000-4000-8000-00000000000a') = 0, 'nothing written yet';
end $$;

create temp table race_result (first text, second text, waited boolean);
do $$
declare
  conn text := format('host=%s port=%s dbname=%s user=%s',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'),
    current_database(), current_user);
  q text := $q$ select apply_order_points('06060606-1000-4000-8000-00000000000a', '06060606-0000-4000-8000-000000000001',
                 1000, 300, null, 0, 290) $q$;
  v_a text;
  v_b text;
  v_busy boolean;
begin
  perform dblink_connect('a', conn);
  perform dblink_connect('b', conn);
  perform dblink_exec('a', 'begin');
  perform dblink_exec('b', 'begin');
  select t.g into v_a from dblink('a', q) as t(g text);
  perform dblink_send_query('b', q);
  perform pg_sleep(0.5);
  v_busy := dblink_is_busy('b') = 1;
  perform dblink_exec('a', 'commit');
  select t.g into v_b from dblink_get_result('b') as t(g text);
  perform t.g from dblink_get_result('b') as t(g text);
  perform dblink_exec('b', 'commit');
  perform dblink_disconnect('a');
  perform dblink_disconnect('b');
  insert into race_result values (v_a, v_b, v_busy);
end $$;

do $$
declare
  r record;
  o record;
begin
  select * into r from race_result;
  assert r.waited, 'the second press waited on the first';
  assert r.first = 'reserved', 'the first press reserves, ' || r.first;
  assert r.second = 'already', 'the second press writes nothing, ' || r.second;
  assert (select count(*) from points_ledger where order_id = '06060606-1000-4000-8000-00000000000a' and kind = 'spend') = 1,
    'one spend for two presses';
  assert pg_temp.balance('06060606-0000-4000-8000-000000000001') = 19000, 'balance down by 1,000 once';
  select * into o from orders where order_number = 'IPP-A';
  assert o.points_spent = 1000 and o.points_discount = 10 and o.discount_amount = 10 and o.total = 290,
    'the Order is repriced together';
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000001', 2000, 0, 280) = 'changed', 'a second amount is refused';
end $$;

update orders set stripe_session_id = 'cs_test_old' where order_number = 'IPP-A';
do $$ begin
  assert remove_order_points('06060606-1000-4000-8000-00000000000a', '06060606-0000-4000-8000-000000000001', 290, null, 0, 300) = 'changed',
    'remove refuses when a Checkout opened since the read';
end $$;
update orders set stripe_session_id = null where order_number = 'IPP-A';

do $$
declare
  o record;
begin
  assert pg_temp.remove('IPP-A', '06060606-0000-4000-8000-000000000002', 0, 300) = 'owner', 'another account cannot remove';
  assert pg_temp.remove('IPP-A', '06060606-0000-4000-8000-000000000001', 0, 299) = 'reprice', 'remove must restore the total';
  assert pg_temp.remove('IPP-A', '06060606-0000-4000-8000-000000000001', 0, 300) = 'removed', 'removed';
  select * into o from orders where order_number = 'IPP-A';
  assert o.points_spent = 0 and o.points_discount = 0 and o.discount_amount = 0 and o.total = 300, 'removing restores the total';
  assert pg_temp.balance('06060606-0000-4000-8000-000000000001') = 20000, 'removing returns the points';
  assert pg_temp.remove('IPP-A', '06060606-0000-4000-8000-000000000001', 0, 300) = 'none', 'a second remove writes nothing';
  assert pg_temp.apply('IPP-A', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'used', 'not applied again once removed';
  assert pg_temp.balance('06060606-0000-4000-8000-000000000001') = 20000, 'still whole';
end $$;

do $$
declare
  o record;
begin
  assert pg_temp.apply('IPP-T', '06060606-0000-4000-8000-000000000002', 1000, 17.10, 208) = 'reprice', 'GST must be recomputed';
  assert pg_temp.apply('IPP-T', '06060606-0000-4000-8000-000000000002', 1000, 17.10, 207.10) = 'reserved', 'GST on the reduced price';
  select * into o from orders where order_number = 'IPP-T';
  assert o.total = 207.10 and o.tax_amount = 17.10 and o.discount_amount = 10, 'T repriced with its tax';
end $$;

do $$ begin
  assert pg_temp.apply('IPP-G', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'reserved', 'G reserved';
  assert not release_points('06060606-1000-4000-8000-00000000000e'), 'no release while the Order is unpaid and not cancelled';
  update orders set status = 'cancelled', cancelled_at = now() where order_number = 'IPP-G';
  assert release_points('06060606-1000-4000-8000-00000000000e'), 'released on cancel';
  assert not release_points('06060606-1000-4000-8000-00000000000e'), 'released once';
  assert pg_temp.balance('06060606-0000-4000-8000-000000000001') = 20000, 'G points back';

  assert pg_temp.apply('IPP-E', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'reserved', 'E reserved';
  assert pg_temp.apply('IPP-H', '06060606-0000-4000-8000-000000000001', 1000, 0, 290) = 'reserved', 'H reserved';
  update orders set status = 'payment_failed' where order_number = 'IPP-H';
  assert not release_points('06060606-1000-4000-8000-000000000011'), 'a failed payment with a live link keeps its points';
  update orders set points_spent = 1000, points_discount = 10 where order_number = 'IPP-F';
  insert into points_ledger (customer_id, kind, points, order_id)
  values ('06060606-0000-4000-8000-000000000001', 'spend', -1000, '06060606-1000-4000-8000-000000000010');
end $$;

do $$
declare
  n integer;
begin
  n := release_stale_point_reservations(now());
  assert n = 0, 'the sweep releases none of E, H (link live) or F (link expired, not cancelled yet): ' || n;
  assert not exists (select 1 from points_ledger where order_id = '06060606-1000-4000-8000-000000000010' and kind = 'spend_release'), 'F kept until cancelled';
  assert not release_points('06060606-1000-4000-8000-000000000010'),
    'no release on an expired link before the Order is cancelled: a Checkout opened before it expired can still be paid';
  assert not exists (select 1 from points_ledger where order_id = '06060606-1000-4000-8000-00000000000f' and kind = 'spend_release'), 'E kept';
  assert not exists (select 1 from points_ledger where order_id = '06060606-1000-4000-8000-000000000011' and kind = 'spend_release'), 'H kept';
  assert release_stale_point_reservations(now()) = 0, 'a second sweep releases nothing';
  assert (select count(*) from points_ledger where order_id = '06060606-1000-4000-8000-00000000000e' and kind = 'spend_release') = 1,
    'G released once after the sweeps';
  update order_payment_links set expires_at = now() - interval '1 minute' where order_id = '06060606-1000-4000-8000-00000000000f';
  assert release_stale_point_reservations(now()) = 0, 'an expired link alone releases nothing';
  update orders set status = 'cancelled', cancelled_at = now() where order_number in ('IPP-E', 'IPP-F');
  assert release_stale_point_reservations(now()) = 2, 'once cancelled the sweep releases E and F';
  assert release_stale_point_reservations(now()) = 0, 'and only once';
end $$;

do $$ begin
  update orders set paid_at = now(), status = 'confirmed' where order_number = 'IPP-H';
  assert pg_temp.remove('IPP-H', '06060606-0000-4000-8000-000000000001', 0, 300) = 'paid', 'a paid Order keeps its points';
  assert not release_points('06060606-1000-4000-8000-000000000011'), 'never released once paid';
end $$;

-- A Staff order with no Result (ADR 0080): Staff use the customer's points as
-- they make it, through reserve_points, so its payment link is already there.
-- S$100 of goods with S$10 off the line, a S$40 Service fee, S$20 of points.
insert into orders (id, order_number, customer_id, email, status, currency, subtotal, discount_amount, tax_amount, total, points_spent, points_discount, shipping_address) values
  ('06060606-1000-4000-8000-000000000020', 'IPP-STAFF', '06060606-0000-4000-8000-000000000001', 'ann@assertinperson.test', 'pending', 'SGD', 140, 30, 0, 110, 2000, 20, '{}');
insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, discount_amount, kind) values
  ('06060606-1000-4000-8000-000000000020', 'EAR', 'Ear pad', 1, 100, 100, 10, 'goods');
insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind, service_key)
select '06060606-1000-4000-8000-000000000020', 'SVC', 'Measurement service', 1, 40, 40, 'service', (select key from service_prices order by key limit 1);
insert into order_payment_links (order_id, expires_at) values ('06060606-1000-4000-8000-000000000020', now() + interval '7 days');

do $$
declare
  ann constant uuid := '06060606-0000-4000-8000-000000000001';
  o   constant uuid := '06060606-1000-4000-8000-000000000020';
  had integer := pg_temp.balance('06060606-0000-4000-8000-000000000001');
begin
  assert reserve_points(ann, o, 2000) = 'reserved', 'a Staff order reserves with its link already made';
  assert reserve_points(ann, o, 2000) = 'reserved', 'asked again, it writes nothing';
  assert pg_temp.balance(ann::text) = had - 2000, 'spent once';
  assert not release_points(o), 'kept while it can still be paid';
  update orders set status = 'cancelled', cancelled_at = now() where id = o;
  assert release_points(o), 'returned on cancel';
  assert not release_points(o), 'once';
  assert pg_temp.balance(ann::text) = had, 'and the balance is whole again';
end $$;

select 'in-person points ok';
