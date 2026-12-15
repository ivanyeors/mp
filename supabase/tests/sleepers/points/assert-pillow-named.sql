-- 10 points per pillow or bolster named (ADR 0064; issue
-- .claude/PRD-sleepers/issues/05-points.md), asserted against real Postgres
-- with every migration applied (scripts/check-points-pillow-named-sql.sh).
-- A throwaway local database only, never a real project. Prints one line,
-- `pillow named points ok`.
--
-- t_save() stands in for the Customer's Save of "Who is this for?": in one
-- transaction it writes the answer as the Customer's (answered_by 'customer',
-- not removed) and calls grant_pillow_named_points(). The race runs two real
-- sessions over dblink, the second blocked behind the first's uncommitted
-- Save.

\set ON_ERROR_STOP 1
set client_min_messages = error;
create extension if not exists dblink;

-- ---------------------------------------------------------------- fixtures
insert into site_settings (key, value) values
  ('points_enabled', 'false'),
  ('points_launch_at', (now() - interval '100 days')::text),
  ('points_milestones', '200:100')
on conflict (key) do update set value = excluded.value;
delete from site_settings where key = 'points_name_pillow';

insert into customers (id, email, first_name) values
  ('05050505-0000-4000-8000-000000000001', 'ann@assertnamed.test', 'Ann'),
  ('05050505-0000-4000-8000-000000000002', 'bo@assertnamed.test', 'Bo'),
  ('05050505-0000-4000-8000-000000000003', 'pat@assertnamed.test', 'Pat');
insert into partner_users (email, application_status) values ('pat@assertnamed.test', 'approved');

insert into customer_sleepers (id, customer_id, name, created_by) values
  ('05050505-5000-4000-8000-000000000001', '05050505-0000-4000-8000-000000000001', 'Mum', 'customer'),
  ('05050505-5000-4000-8000-000000000002', '05050505-0000-4000-8000-000000000001', 'Kai', 'staff');

-- O1 Ann paid; O2 Ann paid, a second order; O3 Ann unpaid; O4 Ann paid, one
-- of two returned; O5 Pat (a partner) paid; O6 Bo paid; O7 Ann paid then
-- fully refunded.
insert into orders (id, order_number, customer_id, email, status, currency, subtotal, discount_amount, total, shipping_address, paid_at, amount_refunded) values
  ('05050505-1000-4000-8000-000000000001', 'NAMED-1', '05050505-0000-4000-8000-000000000001', 'ann@assertnamed.test', 'confirmed', 'SGD', 400, 0, 400, '{}', now(), 0),
  ('05050505-1000-4000-8000-000000000002', 'NAMED-2', '05050505-0000-4000-8000-000000000001', 'ann@assertnamed.test', 'delivered', 'SGD', 200, 0, 200, '{}', now(), 0),
  ('05050505-1000-4000-8000-000000000003', 'NAMED-3', '05050505-0000-4000-8000-000000000001', 'ann@assertnamed.test', 'pending', 'SGD', 200, 0, 200, '{}', null, 0),
  ('05050505-1000-4000-8000-000000000004', 'NAMED-4', '05050505-0000-4000-8000-000000000001', 'ann@assertnamed.test', 'partially_refunded', 'SGD', 400, 0, 400, '{}', now(), 200),
  ('05050505-1000-4000-8000-000000000005', 'NAMED-5', '05050505-0000-4000-8000-000000000003', 'pat@assertnamed.test', 'confirmed', 'SGD', 200, 0, 200, '{}', now(), 0),
  ('05050505-1000-4000-8000-000000000006', 'NAMED-6', '05050505-0000-4000-8000-000000000002', 'bo@assertnamed.test', 'confirmed', 'SGD', 200, 0, 200, '{}', now(), 0),
  ('05050505-1000-4000-8000-000000000007', 'NAMED-7', '05050505-0000-4000-8000-000000000001', 'ann@assertnamed.test', 'refunded', 'SGD', 200, 0, 200, '{}', now(), 200);

insert into order_items (id, order_id, sku, product_title, quantity, returned_quantity, unit_price, total_price, kind) values
  ('05050505-2000-4000-8000-000000000001', '05050505-1000-4000-8000-000000000001', 'P', 'Mpillow Premium', 2, 0, 100, 200, 'goods'),
  ('05050505-2000-4000-8000-000000000002', '05050505-1000-4000-8000-000000000001', 'B', 'Mbolster', 1, 0, 100, 100, 'goods'),
  ('05050505-2000-4000-8000-000000000008', '05050505-1000-4000-8000-000000000001', 'P', 'Mpillow Premium', 1, 0, 100, 100, 'goods'),
  ('05050505-2000-4000-8000-000000000003', '05050505-1000-4000-8000-000000000002', 'P', 'Mpillow Basic', 1, 0, 100, 100, 'goods'),
  ('05050505-2000-4000-8000-000000000009', '05050505-1000-4000-8000-000000000002', 'P', 'Mpillow Basic', 1, 0, 100, 100, 'goods'),
  ('05050505-2000-4000-8000-000000000011', '05050505-1000-4000-8000-000000000002', 'B', 'Mbolster', 1, 0, 100, 100, 'goods'),
  ('05050505-2000-4000-8000-000000000004', '05050505-1000-4000-8000-000000000003', 'P', 'Mpillow Basic', 1, 0, 200, 200, 'goods'),
  ('05050505-2000-4000-8000-000000000005', '05050505-1000-4000-8000-000000000004', 'P', 'Mpillow Basic', 2, 1, 200, 400, 'goods'),
  ('05050505-2000-4000-8000-000000000006', '05050505-1000-4000-8000-000000000005', 'P', 'Mpillow Basic', 1, 0, 200, 200, 'goods'),
  ('05050505-2000-4000-8000-000000000007', '05050505-1000-4000-8000-000000000006', 'P', 'Mpillow Basic', 1, 0, 200, 200, 'goods'),
  ('05050505-2000-4000-8000-000000000010', '05050505-1000-4000-8000-000000000007', 'P', 'Mpillow Basic', 1, 0, 200, 200, 'goods');

-- 100 earned on an order before any of this: the Milestone bonus bar.
insert into points_ledger (customer_id, kind, points) values ('05050505-0000-4000-8000-000000000001', 'earn', 100);

create function pg_temp.t_save(p_customer uuid, p_item uuid, p_unit integer, p_sleeper uuid)
returns integer
language plpgsql
as $$
begin
  insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by)
  values (p_item, p_unit, p_sleeper, 'customer')
  on conflict (order_item_id, unit) do update
     set sleeper_id = excluded.sleeper_id, answered_by = 'customer', answered_at = now(), removed_at = null;
  return grant_pillow_named_points(p_customer, p_item, p_unit);
end;
$$;

create temp view t_named as
  select c.first_name as who, l.points, l.order_id, l.note
    from points_ledger l join customers c on c.id = l.customer_id
   where l.kind = 'pillow_named' and c.email like '%@assertnamed.test';

-- ---------------------------------------------------------------- structure
do $$
declare
  f text := 'public.grant_pillow_named_points(uuid, uuid, integer)';
begin
  assert not has_function_privilege('anon', f, 'execute'), 'anon executes the grant';
  assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated executes the grant';
  assert has_function_privilege('service_role', f, 'execute'), 'service_role cannot execute the grant';
  assert not has_function_privilege('anon', 'public.points_settings()', 'execute'), 'anon reads the settings function';

  -- Nothing else grants this kind: one function in the database names it.
  assert (select array_agg(p.proname::text) from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prosrc like '%pillow_named%')
         = array['grant_pillow_named_points'], 'another function writes pillow_named';

  -- The amount: default 10, missing or malformed reads 10, a saved one is read.
  assert (select name_pillow from points_settings()) = 10, 'missing: 10';
  insert into site_settings (key, value) values ('points_name_pillow', 'ten');
  assert (select name_pillow from points_settings()) = 10, 'malformed: 10';
  update site_settings set value = ' 25 ' where key = 'points_name_pillow';
  assert (select name_pillow from points_settings()) = 25, 'saved: 25';
  update site_settings set value = '10' where key = 'points_name_pillow';

  begin
    insert into points_ledger (customer_id, kind, points) values ('05050505-0000-4000-8000-000000000001', 'pillow_named', -10);
    assert false, 'a negative pillow_named entry was accepted';
  exception when check_violation then null;
  end;
end $$;

-- ---------------------------------------------------------------- the rules
do $$
declare
  ann constant uuid := '05050505-0000-4000-8000-000000000001';
  bo  constant uuid := '05050505-0000-4000-8000-000000000002';
  pat constant uuid := '05050505-0000-4000-8000-000000000003';
  mum constant uuid := '05050505-5000-4000-8000-000000000001';
  kai constant uuid := '05050505-5000-4000-8000-000000000002';
  l1  constant uuid := '05050505-2000-4000-8000-000000000001';
  l2  constant uuid := '05050505-2000-4000-8000-000000000002';
  l3  constant uuid := '05050505-2000-4000-8000-000000000003';
  l4  constant uuid := '05050505-2000-4000-8000-000000000004';
  l5  constant uuid := '05050505-2000-4000-8000-000000000005';
  l6  constant uuid := '05050505-2000-4000-8000-000000000006';
  l7  constant uuid := '05050505-2000-4000-8000-000000000007';
  l8  constant uuid := '05050505-2000-4000-8000-000000000008';
  l10 constant uuid := '05050505-2000-4000-8000-000000000010';
  v   integer;
begin
  -- Points off: the Save writes no entry.
  v := pg_temp.t_save(ann, l1, 1, mum);
  assert v = 0 and not exists (select 1 from t_named), 'points off: nothing, ' || v;

  update site_settings set value = 'true' where key = 'points_enabled';

  -- The first Save once Points are on pays; the entry names the order.
  v := pg_temp.t_save(ann, l1, 1, mum);
  assert v = 10, 'first Save pays 10, ' || v;
  assert (select count(*) from t_named) = 1, 'one entry';
  assert (select note from t_named) = 'Order NAMED-1, unit 1', 'the note names the order: ' || (select note from t_named);
  assert (select order_id from t_named) = '05050505-1000-4000-8000-000000000001', 'the entry carries the order';
  assert (select a.points_ledger_id is not null from order_item_sleepers a where a.order_item_id = l1 and a.unit = 1), 'the unit keeps its entry';

  -- Answering a unit twice: one entry.
  v := pg_temp.t_save(ann, l1, 1, mum);
  assert v = 0 and (select count(*) from t_named) = 1, 'a second Save pays nothing';

  -- Save, remove, save again: one entry. Save, change, save: one entry.
  update order_item_sleepers set removed_at = now() where order_item_id = l1 and unit = 1;
  assert grant_pillow_named_points(ann, l1, 1) = 0, 'a removed answer pays nothing';
  v := pg_temp.t_save(ann, l1, 1, mum);
  assert v = 0, 'save after remove pays nothing, ' || v;
  v := pg_temp.t_save(ann, l1, 1, null);
  assert v = 0, 'a change pays nothing, ' || v;
  v := pg_temp.t_save(ann, l1, 1, kai);
  assert v = 0 and (select count(*) from t_named) = 1, 'changes pay nothing';

  -- Me earns the same as a name.
  v := pg_temp.t_save(ann, l1, 2, null);
  assert v = 10, 'Me pays 10, ' || v;
  assert (select count(*) from t_named) = 2, 'Me: a second entry';

  -- A Staff answer writes no entry; the Customer's first Save of that unit
  -- still pays, once.
  insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by) values (l2, 1, kai, 'staff');
  assert grant_pillow_named_points(ann, l2, 1) = 0, 'a Staff answer pays nothing';
  assert (select count(*) from t_named) = 2, 'Staff answer: no entry';
  v := pg_temp.t_save(ann, l2, 1, kai);
  assert v = 10, 'Staff named first: the Customer''s first Save pays, ' || v;
  v := pg_temp.t_save(ann, l2, 1, kai);
  assert v = 0 and (select count(*) from t_named) = 3, 'Staff named first: once';

  -- A Result's carried Pillow for answer writes no entry by itself.
  insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by) values (l8, 1, mum, 'result');
  assert grant_pillow_named_points(ann, l8, 1) = 0, 'a carried answer pays nothing';
  assert (select count(*) from t_named) = 3, 'carried answer: no entry';

  -- A second order's pillow pays again.
  v := pg_temp.t_save(ann, l3, 1, mum);
  assert v = 10 and (select count(*) from t_named where note = 'Order NAMED-2') = 1, 'a second order pays, ' || v;

  -- An unpaid order, a returned unit, a fully refunded order, a partner, and
  -- a line that is not the caller's write nothing.
  assert pg_temp.t_save(ann, l4, 1, mum) = 0, 'unpaid: nothing';
  assert pg_temp.t_save(ann, l5, 2, mum) = 0, 'returned unit 2 of 2: nothing';
  assert pg_temp.t_save(ann, l10, 1, mum) = 0, 'refunded order: nothing';
  assert pg_temp.t_save(pat, l6, 1, null) = 0, 'a partner: nothing';
  assert pg_temp.t_save(ann, l7, 1, null) = 0, 'Bo''s line, Ann''s call: nothing';
  assert grant_pillow_named_points(ann, '05050505-2000-4000-8000-0000000000ff', 1) = 0, 'no such line: nothing';
  assert (select count(*) from t_named) = 4, 'none of those wrote an entry';
  assert not exists (select 1 from t_named where who = 'Pat'), 'Pat earned none';

  -- The unit still held on that order pays; Bo's own Save of his line pays.
  assert pg_temp.t_save(ann, l5, 1, mum) = 10, 'kept unit 1 of 2 pays';
  assert pg_temp.t_save(bo, l7, 1, null) = 10, 'Bo''s own Save pays';
  assert (select note from t_named where who = 'Bo') = 'Order NAMED-6', 'a single unit names the order alone';

  -- Points switched off again: nothing.
  update site_settings set value = 'false' where key = 'points_enabled';
  assert grant_pillow_named_points(ann, l8, 1) = 0, 'off again: nothing';
  update site_settings set value = 'true' where key = 'points_enabled';

  -- The amount is the setting's.
  update site_settings set value = '25' where key = 'points_name_pillow';
  assert pg_temp.t_save(ann, l8, 1, mum) = 25, 'the saved amount is paid';
  update site_settings set value = '10' where key = 'points_name_pillow';

  -- Not taken back on a return: the entry stays when the unit is returned.
  update order_items set returned_quantity = 2 where id = l1;
  assert (select count(*) from t_named where note like 'Order NAMED-1, unit%') = 2, 'no clawback on a return';

  -- The Milestone bonus bar does not move: 100 earned, 75 named.
  assert (select sum(points) from t_named where who = 'Ann') = 10 * 5 + 25, 'Ann: five at 10, one at 25';
  assert (select earned from points_milestone_progress where customer_id = ann) = 100, 'named points do not count as earned';
  assert grant_milestone_bonuses_for(ann) = 0, 'no milestone bonus from named points';
  assert (select available from points_balance(ann)) = 100 + 75, 'named points are in the balance';
end $$;

-- ---------------------------------------------------------------- the races
-- Two requests at once write one entry. In both, the second waits on the
-- first's uncommitted work, then finds the unit paid. First two whole Saves
-- of a new unit; then two grants of a unit the Customer already answered,
-- which only the grant's own lock on the unit holds apart.
insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by)
values ('05050505-2000-4000-8000-000000000011', 1, null, 'customer');

create temp table race_sql (name text primary key, q text);
insert into race_sql values
  ('save', $q$
    insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by)
    values ('05050505-2000-4000-8000-000000000009', 1, null, 'customer')
    on conflict (order_item_id, unit) do update set answered_by = 'customer', removed_at = null
    returning grant_pillow_named_points('05050505-0000-4000-8000-000000000001', '05050505-2000-4000-8000-000000000009', 1)
  $q$),
  ('grant', $q$
    select grant_pillow_named_points('05050505-0000-4000-8000-000000000001', '05050505-2000-4000-8000-000000000011', 1)
  $q$);
create temp table race_result (name text, first integer, second integer, waited boolean);

do $$
declare
  conn text := format('host=%s port=%s dbname=%s user=%s',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'),
    current_database(), current_user);
  r      record;
  v_a    integer;
  v_b    integer;
  v_busy boolean;
begin
  for r in select * from race_sql order by name desc loop
    perform dblink_connect('a', conn);
    perform dblink_connect('b', conn);
    perform dblink_exec('a', 'begin');
    perform dblink_exec('b', 'begin');
    select t.g into v_a from dblink('a', r.q) as t(g integer);
    perform dblink_send_query('b', r.q);
    perform pg_sleep(0.5);
    v_busy := dblink_is_busy('b') = 1;
    perform dblink_exec('a', 'commit');
    select t.g into v_b from dblink_get_result('b') as t(g integer);
    perform t.g from dblink_get_result('b') as t(g integer);
    perform dblink_exec('b', 'commit');
    perform dblink_disconnect('a');
    perform dblink_disconnect('b');
    insert into race_result values (r.name, v_a, v_b, v_busy);
  end loop;
end $$;

do $$
declare
  r record;
begin
  for r in select * from race_result loop
    assert r.waited, 'race ' || r.name || ': the second did not wait on the first';
    assert r.first = 10, 'race ' || r.name || ': the first pays, ' || r.first;
    assert r.second = 0, 'race ' || r.name || ': the second pays nothing, ' || r.second;
  end loop;
  assert (select count(*) from race_result) = 2, 'both races ran';
  assert (select count(*) from points_ledger l
            join order_item_sleepers a on a.points_ledger_id = l.id
           where a.order_item_id in ('05050505-2000-4000-8000-000000000009', '05050505-2000-4000-8000-000000000011')) = 2,
         'races: one entry per unit';
  assert (select count(*) from t_named where note = 'Order NAMED-2') = 3, 'races: NAMED-2 has three entries, one per unit';
end $$;

select 'pillow named points ok';
