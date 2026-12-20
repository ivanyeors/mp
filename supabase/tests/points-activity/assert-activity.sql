-- Points for care, sleep, visits and reviews (ADR 0070; issue
-- .claude/PRD-account-home/issues/02-points-and-data.md), asserted against
-- real Postgres with every migration applied
-- (scripts/check-points-activity-sql.sh). A throwaway local database only,
-- never a real project. Prints one line, `activity points ok`.
--
-- Ann holds two Premium Mpillows and a Mbolster (ACT-1) and a Basic Mpillow
-- (ACT-2); her ACT-5 is unpaid. Bo holds one Premium Mpillow (ACT-4). Pat is
-- a partner (ACT-3). Each kind is paid by its one function; each is called
-- twice, and after a delete, a no-show or a second link, and pays once. The
-- races run two real sessions over dblink, the second blocked behind the
-- first's uncommitted call; a whole wash 21 days after the other's is refused.

\set ON_ERROR_STOP 1
set client_min_messages = error;
create extension if not exists dblink;

-- ---------------------------------------------------------------- seeded
do $$
begin
  assert (select array_agg(key || '=' || value order by key) from site_settings
           where key in ('points_care_sheets', 'points_care_case', 'points_care_whole', 'points_care_month',
                         'points_sleep_night', 'points_visit', 'points_review', 'points_google_review'))
         = array['points_care_case=2', 'points_care_month=5', 'points_care_sheets=1', 'points_care_whole=5',
                 'points_google_review=50', 'points_review=100', 'points_sleep_night=1', 'points_visit=50'],
         'the eight amounts are seeded with the PRD''s defaults';
end $$;

-- ---------------------------------------------------------------- fixtures
insert into site_settings (key, value) values
  ('points_enabled', 'true'),
  ('points_launch_at', (now() - interval '100 days')::text),
  ('points_milestones', '200:100')
on conflict (key) do update set value = excluded.value;

insert into customers (id, email, first_name) values
  ('06060606-0000-4000-8000-000000000001', 'ann@assertactivity.test', 'Ann'),
  ('06060606-0000-4000-8000-000000000002', 'bo@assertactivity.test', 'Bo'),
  ('06060606-0000-4000-8000-000000000003', 'pat@assertactivity.test', 'Pat');
insert into partner_users (email, application_status) values ('pat@assertactivity.test', 'approved');

insert into products (slug, product_type, status) values
  ('mpillow-premium', 'pillow', 'active'),
  ('mpillow-basic', 'pillow', 'active'),
  ('mbolster', 'bolster', 'active'),
  ('assert-slope-mattress', 'accessory', 'active')
on conflict (slug) do nothing;

insert into orders (id, order_number, customer_id, email, status, currency, subtotal, discount_amount, total, shipping_address, paid_at, delivered_at, amount_refunded) values
  ('06060606-1000-4000-8000-000000000001', 'ACT-1', '06060606-0000-4000-8000-000000000001', 'ann@assertactivity.test', 'delivered', 'SGD', 500, 0, 500, '{}', now() - interval '60 days', now() - interval '55 days', 0),
  ('06060606-1000-4000-8000-000000000002', 'ACT-2', '06060606-0000-4000-8000-000000000001', 'ann@assertactivity.test', 'delivered', 'SGD', 200, 0, 200, '{}', now() - interval '30 days', now() - interval '25 days', 0),
  ('06060606-1000-4000-8000-000000000003', 'ACT-3', '06060606-0000-4000-8000-000000000003', 'pat@assertactivity.test', 'delivered', 'SGD', 200, 0, 200, '{}', now() - interval '30 days', now() - interval '25 days', 0),
  ('06060606-1000-4000-8000-000000000004', 'ACT-4', '06060606-0000-4000-8000-000000000002', 'bo@assertactivity.test', 'delivered', 'SGD', 200, 0, 200, '{}', now() - interval '30 days', now() - interval '25 days', 0),
  ('06060606-1000-4000-8000-000000000005', 'ACT-5', '06060606-0000-4000-8000-000000000001', 'ann@assertactivity.test', 'pending', 'SGD', 200, 0, 200, '{}', null, null, 0);

insert into order_items (id, order_id, sku, product_title, quantity, returned_quantity, unit_price, total_price, kind, customization_snapshot) values
  ('06060606-2000-4000-8000-000000000001', '06060606-1000-4000-8000-000000000001', 'P', 'Premium Mpillow', 2, 0, 200, 400, 'goods',
   '{"result_id": "res-act-1", "product_type": "pillow", "assigned_tier": "premium"}'),
  ('06060606-2000-4000-8000-000000000002', '06060606-1000-4000-8000-000000000001', 'B', 'Mbolster', 1, 0, 100, 100, 'goods',
   '{"result_id": "res-act-2", "product_type": "bolster"}'),
  ('06060606-2000-4000-8000-000000000003', '06060606-1000-4000-8000-000000000002', 'P', 'Basic Mpillow', 1, 0, 200, 200, 'goods',
   '{"result_id": "res-act-3", "product_type": "pillow", "assigned_tier": "basic"}'),
  ('06060606-2000-4000-8000-000000000004', '06060606-1000-4000-8000-000000000003', 'P', 'Premium Mpillow', 1, 0, 200, 200, 'goods',
   '{"result_id": "res-act-4", "product_type": "pillow", "assigned_tier": "premium"}'),
  ('06060606-2000-4000-8000-000000000005', '06060606-1000-4000-8000-000000000004', 'P', 'Premium Mpillow', 1, 0, 200, 200, 'goods',
   '{"result_id": "res-act-5", "product_type": "pillow", "assigned_tier": "premium"}'),
  ('06060606-2000-4000-8000-000000000006', '06060606-1000-4000-8000-000000000005', 'P', 'Basic Mpillow', 1, 0, 200, 200, 'goods',
   '{"result_id": "res-act-6", "product_type": "pillow", "assigned_tier": "basic"}');

insert into readjustment_bookings (id, customer_id, purchase_source, product_label, product_type, complimentary, fee_amount, location_name, start_at, end_at, guest_name, phone, email, status) values
  ('06060606-3000-4000-8000-000000000001', '06060606-0000-4000-8000-000000000001', 'unlisted', 'Premium Mpillow, Size M', 'pillow', false, 0, 'Studio', now() - interval '2 days', now() - interval '2 days' + interval '30 minutes', 'Ann', '91230001', 'ann@assertactivity.test', 'booked'),
  ('06060606-3000-4000-8000-000000000002', '06060606-0000-4000-8000-000000000003', 'unlisted', 'Premium Mpillow, Size S', 'pillow', false, 0, 'Studio', now() - interval '2 days', now() - interval '2 days' + interval '30 minutes', 'Pat', '91230003', 'pat@assertactivity.test', 'attended'),
  ('06060606-3000-4000-8000-000000000003', '06060606-0000-4000-8000-000000000001', 'unlisted', 'Basic Mpillow, Size L', 'pillow', false, 0, 'Studio', now() - interval '1 days', now() - interval '1 days' + interval '30 minutes', 'Ann', '91230001', 'ann@assertactivity.test', 'no_show');

insert into product_reviews (id, product_id, customer_id, order_id, author_name, rating, status)
select v.id::uuid, p.id, v.customer_id::uuid, v.order_id::uuid, v.author, v.rating, v.status::review_status
  from (values
    ('06060606-4000-4000-8000-000000000001', 'mpillow-premium', '06060606-0000-4000-8000-000000000001', '06060606-1000-4000-8000-000000000001', 'Ann', 2, 'pending'),
    ('06060606-4000-4000-8000-000000000002', 'mpillow-premium', '06060606-0000-4000-8000-000000000001', '06060606-1000-4000-8000-000000000001', 'Ann', 5, 'pending'),
    ('06060606-4000-4000-8000-000000000003', 'mpillow-basic', '06060606-0000-4000-8000-000000000001', null, 'Ann', 5, 'approved'),
    ('06060606-4000-4000-8000-000000000004', 'assert-slope-mattress', '06060606-0000-4000-8000-000000000001', '06060606-1000-4000-8000-000000000001', 'Ann', 5, 'approved'),
    ('06060606-4000-4000-8000-000000000005', 'mbolster', '06060606-0000-4000-8000-000000000001', '06060606-1000-4000-8000-000000000001', 'Ann', 4, 'rejected'),
    ('06060606-4000-4000-8000-000000000006', 'mpillow-premium', '06060606-0000-4000-8000-000000000001', '06060606-1000-4000-8000-000000000004', 'Ann', 5, 'approved'),
    ('06060606-4000-4000-8000-000000000007', 'mpillow-premium', '06060606-0000-4000-8000-000000000003', '06060606-1000-4000-8000-000000000003', 'Pat', 5, 'approved'),
    ('06060606-4000-4000-8000-000000000008', 'mpillow-basic', '06060606-0000-4000-8000-000000000001', '06060606-1000-4000-8000-000000000005', 'Ann', 5, 'approved'),
    ('06060606-4000-4000-8000-000000000009', 'mpillow-basic', '06060606-0000-4000-8000-000000000001', '06060606-1000-4000-8000-000000000001', 'Ann', 5, 'approved'),
    ('06060606-4000-4000-8000-000000000010', 'mpillow-premium', '06060606-0000-4000-8000-000000000002', '06060606-1000-4000-8000-000000000004', 'Bo', 1, 'approved')
  ) as v(id, slug, customer_id, order_id, author, rating, status)
  join products p on p.slug = v.slug;

insert into google_reviews (id, review_name, star_rating, reviewer_name) values
  ('06060606-5000-4000-8000-000000000001', 'accounts/1/locations/2/reviews/act-1', 1, 'Ann'),
  ('06060606-5000-4000-8000-000000000002', 'accounts/1/locations/2/reviews/act-2', 5, 'Ann T'),
  ('06060606-5000-4000-8000-000000000003', 'accounts/1/locations/2/reviews/act-3', 5, 'Pat');

-- 100 earned on an order before any of this: the Milestone bonus bar.
insert into points_ledger (customer_id, kind, points) values ('06060606-0000-4000-8000-000000000001', 'earn', 100);

create function pg_temp.refused(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when check_violation then
  return true;
end;
$$;

create temp view t_act as
  select c.first_name as who, l.kind, l.points, l.activity_key, l.note
    from points_ledger l join customers c on c.id = l.customer_id
   where c.email like '%@assertactivity.test' and l.activity_key is not null;

-- ---------------------------------------------------------------- structure
do $$
declare
  f text;
  k text;
begin
  foreach f in array array[
    'public.record_care_tick(uuid, text, date, integer)',
    'public.grant_care_month(uuid, text)',
    'public.log_sleep_night(uuid, date, time, time, text)',
    'public.grant_visit_attended(uuid)',
    'public.grant_review_checked(uuid)',
    'public.approve_shop_review(uuid, text[])',
    'public.grant_google_review_linked(uuid)'
  ] loop
    assert not has_function_privilege('anon', f, 'execute'), 'anon executes ' || f;
    assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated executes ' || f;
    assert has_function_privilege('service_role', f, 'execute'), 'service_role cannot execute ' || f;
  end loop;

  foreach f in array array['public.care_ticks', 'public.sleep_nights', 'public.google_review_claims', 'public.care_starts'] loop
    foreach k in array array['select', 'insert', 'update', 'delete'] loop
      assert not has_table_privilege('anon', f, k), 'anon may ' || k || ' ' || f;
      assert not has_table_privilege('authenticated', f, k), 'authenticated may ' || k || ' ' || f;
    end loop;
    assert (select relrowsecurity from pg_class where oid = f::regclass), 'no RLS on ' || f;
  end loop;
  assert has_table_privilege('service_role', 'public.care_starts', 'select'), 'service_role cannot read care_starts';
  assert has_table_privilege('service_role', 'public.care_starts', 'insert'), 'service_role cannot add to care_starts';
  assert not has_table_privilege('service_role', 'public.care_starts', 'update'), 'service_role may change a start';
  assert not has_table_privilege('service_role', 'public.care_starts', 'delete'), 'service_role may delete a start';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'care_starts'), 'a policy opens care_starts';
  assert not has_column_privilege('authenticated', 'public.customers', 'wash_day', 'select'), 'authenticated reads wash_day';
  assert not has_column_privilege('authenticated', 'public.customers', 'wash_day', 'update'), 'authenticated writes wash_day';
  assert not has_column_privilege('anon', 'public.customers', 'wash_day', 'select'), 'anon reads wash_day';
  assert not has_column_privilege('authenticated', 'public.customers', 'wash_day_set_on', 'select'), 'authenticated reads wash_day_set_on';
  assert not has_column_privilege('authenticated', 'public.customers', 'wash_day_set_on', 'update'), 'authenticated writes wash_day_set_on';

  -- One function in the database writes each kind.
  foreach k in array array['care_done', 'care_month', 'sleep_logged', 'visit_attended', 'review_checked', 'google_review_linked'] loop
    assert (select array_agg(p.proname::text) from pg_proc p
             where p.pronamespace = 'public'::regnamespace
               and p.prosrc ~* ('insert\s+into\s+(public\.)?points_ledger[^;]*''' || k || ''''))
           = array[case k
                     when 'care_done' then 'record_care_tick'
                     when 'care_month' then 'grant_care_month'
                     when 'sleep_logged' then 'log_sleep_night'
                     when 'visit_attended' then 'grant_visit_attended'
                     when 'review_checked' then 'grant_review_checked'
                     else 'grant_google_review_linked'
                   end],
           'another function writes ' || k;
  end loop;

  -- The amounts: missing or malformed read as the default, a saved one is read.
  delete from site_settings where key like 'points\_care\_%' or key in ('points_sleep_night', 'points_visit', 'points_review', 'points_google_review');
  assert (select row(care_sheets, care_case, care_whole, care_month, sleep_night, visit, review, google_review)::text from points_settings())
         = '(1,2,5,5,1,50,100,50)', 'missing: the defaults';
  insert into site_settings (key, value) values
    ('points_care_sheets', 'one'), ('points_care_case', '-2'), ('points_care_whole', '2.5'), ('points_care_month', ''),
    ('points_sleep_night', '1234567'), ('points_visit', ' 75 '), ('points_review', '0'), ('points_google_review', '60');
  assert (select row(care_sheets, care_case, care_whole, care_month, sleep_night, visit, review, google_review)::text from points_settings())
         = '(1,2,5,5,1,75,0,60)', 'malformed: the defaults; saved: read';
  update site_settings set value = v.value
    from (values ('points_care_sheets', '1'), ('points_care_case', '2'), ('points_care_whole', '5'), ('points_care_month', '5'),
                 ('points_sleep_night', '1'), ('points_visit', '50'), ('points_review', '100'), ('points_google_review', '50')) v(key, value)
   where site_settings.key = v.key;

  begin
    insert into points_ledger (customer_id, kind, points, activity_key) values ('06060606-0000-4000-8000-000000000001', 'care_done', -1, 'sheets:2026-01-02');
    assert false, 'a negative care_done entry was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into points_ledger (customer_id, kind, points) values ('06060606-0000-4000-8000-000000000001', 'sleep_logged', 1);
    assert false, 'an activity entry without its key was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into points_ledger (customer_id, kind, points, activity_key) values ('06060606-0000-4000-8000-000000000001', 'earn', 1, 'x');
    assert false, 'an earn entry with an activity key was accepted';
  exception when check_violation then null;
  end;
  begin
    update customers set wash_day = 8 where id = '06060606-0000-4000-8000-000000000001';
    assert false, 'wash day 8 was accepted';
  exception when check_violation then null;
  end;
  assert (select wash_day from customers where id = '06060606-0000-4000-8000-000000000001') = 5, 'the wash day is Friday by default';
end $$;

-- ---------------------------------------------------------------- ticks
do $$
declare
  ann   constant uuid := '06060606-0000-4000-8000-000000000001';
  bo    constant uuid := '06060606-0000-4000-8000-000000000002';
  pat   constant uuid := '06060606-0000-4000-8000-000000000003';
  today constant date := (now() at time zone 'Asia/Singapore')::date;
begin
  assert record_care_tick(ann, 'sheets', today - 14, 3) = 3, 'sheets: 1 per pillow, three pillows';
  assert record_care_tick(ann, 'sheets', today - 14, 3) = 0, 'a second tick of the same wash pays nothing';
  assert record_care_tick(ann, 'sheets', today - 14, 2) = 0, 'a second tick with another count pays nothing';
  assert (select count(*) from care_ticks where customer_id = ann and task = 'sheets' and due_on = today - 14) = 1, 'one tick';
  assert (select count(*) from t_act where who = 'Ann' and kind = 'care_done' and activity_key = 'sheets:' || to_char(today - 14, 'YYYY-MM-DD')) = 1, 'one entry';
  assert (select points_ledger_id is not null from care_ticks where customer_id = ann and due_on = today - 14), 'the tick keeps its entry';
  assert (select note from t_act where kind = 'care_done' and activity_key = 'sheets:' || to_char(today - 14, 'YYYY-MM-DD'))
         = 'Cover sheets, ' || to_char(today - 14, 'FMDD Mon YYYY') || ', 3 pillows', 'the note says the wash, not the Customer';
  assert record_care_tick(ann, 'case', today - 14, 3) = 6, 'case: 2 per pillow';
  assert record_care_tick(ann, 'whole', today - 3, 1) = 5, 'whole: 5 per pillow';
  assert record_care_tick(ann, 'sheets', today, 3) = 3, 'today can be ticked';

  assert record_care_tick(ann, 'sheets', today - 8, 3) = 0, 'six days after a ticked wash: the same round, nothing';
  assert record_care_tick(ann, 'case', today - 20, 3) = 0, 'six days before a ticked case wash: the same round, nothing';
  assert record_care_tick(ann, 'whole', today - 9, 1) = 0, 'six days before a ticked whole wash: the same round, nothing';
  assert not exists (select 1 from care_ticks where customer_id = ann and (task, due_on) in
                       (('sheets', today - 8), ('case', today - 20), ('whole', today - 9))), 'the same round writes no tick';
  assert not exists (select 1 from t_act where activity_key in ('sheets:' || to_char(today - 8, 'YYYY-MM-DD'),
                       'case:' || to_char(today - 20, 'YYYY-MM-DD'), 'whole:' || to_char(today - 9, 'YYYY-MM-DD'))),
         'the same round writes no entry';

  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 1)', ann, 'whole', today - 24)), 'a whole wash 21 days before one ticked';
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 1)', ann, 'whole', today - 302)), 'a whole wash 299 days before one ticked';
  assert not exists (select 1 from care_ticks where customer_id = ann and task = 'whole' and due_on in (today - 24, today - 302)), 'a refused whole wash writes no tick';
  assert record_care_tick(ann, 'whole', today - 303, 1) = 5, 'a whole wash 300 days before one ticked pays';

  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 1)', ann, 'sheets', today + 1)), 'a wash still ahead';
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 0)', ann, 'sheets', today - 7)), 'no pillows';
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 4)', ann, 'sheets', today - 7)), 'more pillows than Ann holds (the bolster and the unpaid one do not count)';
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 1)', ann, 'bolster', today - 7)), 'not a task';
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 1)', 'ffffffff-0000-4000-8000-000000000000', 'sheets', today - 7)), 'nobody holds a pillow';
  assert not exists (select 1 from care_ticks where customer_id = ann and due_on in (today + 1, today - 7)), 'a refused tick writes nothing';

  update site_settings set value = 'false' where key = 'points_enabled';
  assert record_care_tick(ann, 'sheets', today - 21, 3) = 0, 'Points off: nothing';
  update site_settings set value = 'true' where key = 'points_enabled';
  assert record_care_tick(ann, 'sheets', today - 21, 3) = 0, 'turned back on: that wash is already ticked';
  assert exists (select 1 from care_ticks where customer_id = ann and due_on = today - 21 and points_ledger_id is null), 'Points off: the tick is kept';

  update site_settings set value = '0' where key = 'points_care_case';
  assert record_care_tick(ann, 'case', today - 42, 3) = 0, 'an amount of 0: nothing';
  update site_settings set value = '2' where key = 'points_care_case';
  assert exists (select 1 from care_ticks where customer_id = ann and task = 'case' and due_on = today - 42 and points_ledger_id is null), 'amount 0: the tick is kept';

  assert record_care_tick(pat, 'sheets', today - 7, 1) = 0, 'a partner: nothing';
  assert exists (select 1 from care_ticks where customer_id = pat and due_on = today - 7), 'a partner: the tick is kept';
  assert not exists (select 1 from t_act where who = 'Pat'), 'a partner: no entry';
  assert not exists (select 1 from t_act where activity_key in ('sheets:' || to_char(today - 21, 'YYYY-MM-DD'), 'case:' || to_char(today - 42, 'YYYY-MM-DD'))),
         'Points off and an amount of 0 wrote no entry';

  -- Month complete
  assert grant_care_month(ann, to_char(today - 14, 'YYYY-MM')) = 5, 'a month with ticks pays 5';
  assert grant_care_month(ann, to_char(today - 14, 'YYYY-MM')) = 0, 'a month pays once';
  assert (select count(*) from t_act where who = 'Ann' and kind = 'care_month') = 1, 'one month entry';
  assert grant_care_month(bo, to_char(today, 'YYYY-MM')) = 0, 'a month with no tick pays nothing';
  assert grant_care_month(ann, '2020-01') = 0, 'a month Ann ticked nothing in pays nothing';
  assert pg_temp.refused(format('select grant_care_month(%L, %L)', ann, to_char(today + interval '1 month', 'YYYY-MM'))), 'a month still ahead';
  assert pg_temp.refused(format('select grant_care_month(%L, %L)', ann, '2026-13')), 'not a month';
  assert grant_care_month(pat, to_char(today - 7, 'YYYY-MM')) = 0, 'a partner: no month bonus';

  assert record_care_tick(ann, 'sheets', '2025-06-06', 3) = 3, 'a June 2025 wash';
  assert record_care_tick(ann, 'sheets', '2025-07-04', 3) = 3, 'a July 2025 wash';
  update site_settings set value = 'false' where key = 'points_enabled';
  assert grant_care_month(ann, '2025-06') = 0, 'Points off: no month bonus';
  update site_settings set value = 'true' where key = 'points_enabled';
  assert grant_care_month(ann, '2025-06') = 5, 'Points off wrote nothing: on again, June pays';
  update site_settings set value = '0' where key = 'points_care_month';
  assert grant_care_month(ann, '2025-07') = 0, 'an amount of 0: no month bonus';
  update site_settings set value = '5' where key = 'points_care_month';
  assert not exists (select 1 from t_act where kind = 'care_month' and activity_key = '2025-07'), 'amount 0 wrote no entry';
end $$;

-- ---------------------------------------------------------------- pillows on record
-- Cy was a Shopify customer and bought nothing here: Staff linked her pillow,
-- and her Sleeper Dan has a Fitting record. Each is one pillow (lib/care/
-- server.ts), so she can tick two and no more. Ed has a fitting but no
-- Shopify-era order and no link: no pillow on record, nothing to tick. Fay
-- changed her Wash day four days ago: a wash due before that never ticks.
insert into customer_import_batches (id, source, file_name, file_sha256, rows_total, exported_at)
values ('06060606-6000-4000-8000-0000000000b0', 'shopify_customers_csv', 'assert-activity.csv', repeat('e', 64), 1, '2026-10-20');
insert into customers (id, email, first_name) values
  ('06060606-0000-4000-8000-000000000004', 'cy@assertactivity.test', 'Cy'),
  ('06060606-0000-4000-8000-000000000005', 'ed@assertactivity.test', 'Ed'),
  ('06060606-0000-4000-8000-000000000006', 'fay@assertactivity.test', 'Fay');
insert into migrated_customers (customer_id, batch_id, created_by_import, email_marketing_at_export, exported_at, shopify_orders_count)
values ('06060606-0000-4000-8000-000000000004', '06060606-6000-4000-8000-0000000000b0', true, 'no', '2026-10-20', 2);
insert into customer_sleepers (id, customer_id, name, created_by) values
  ('06060606-7000-4000-8000-000000000001', '06060606-0000-4000-8000-000000000004', 'Dan', 'staff');
insert into customer_pillows (customer_id, sleeper_id, pillow_size) values
  ('06060606-0000-4000-8000-000000000004', null, 'M'),
  ('06060606-0000-4000-8000-000000000006', null, 'S');
insert into customer_fittings (customer_id, sleeper_id, source, created_customer, fitted_at) values
  ('06060606-0000-4000-8000-000000000004', '06060606-7000-4000-8000-000000000001', 'staff', false, now() - interval '40 days'),
  ('06060606-0000-4000-8000-000000000004', '06060606-7000-4000-8000-000000000001', 'staff', false, now() - interval '20 days'),
  ('06060606-0000-4000-8000-000000000005', null, 'staff', false, now() - interval '40 days');

do $$
declare
  cy    constant uuid := '06060606-0000-4000-8000-000000000004';
  ed    constant uuid := '06060606-0000-4000-8000-000000000005';
  fay   constant uuid := '06060606-0000-4000-8000-000000000006';
  today constant date := (now() at time zone 'Asia/Singapore')::date;
begin
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 3)', cy, 'sheets', today - 7)), 'Cy: three pillows, and she holds two';
  assert record_care_tick(cy, 'sheets', today - 7, 2) = 2, 'Cy: her linked pillow and Dan''s fitted one, 1 each';
  assert (select note from t_act where who = 'Cy' and kind = 'care_done') = 'Cover sheets, ' || to_char(today - 7, 'FMDD Mon YYYY') || ', 2 pillows',
         'Cy: the entry counts both';
  assert record_care_tick(cy, 'whole', today - 400, 1) = 5, 'Cy: a whole wash';
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 1)', cy, 'whole', today - 200)), 'Cy: a whole wash 200 days after one ticked';
  assert record_care_tick(cy, 'whole', today - 100, 1) = 5, 'Cy: a whole wash 300 days after one ticked pays';
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 1)', ed, 'sheets', today - 7)), 'Ed: a fitting with no Shopify-era order is no pillow';

  update customers set wash_day = 6, wash_day_set_on = today - 4 where id = fay;
  assert pg_temp.refused(format('select record_care_tick(%L, %L, %L, 1)', fay, 'case', today - 5)), 'Fay: due before the wash day changed';
  assert not exists (select 1 from care_ticks where customer_id = fay), 'Fay: the refused tick writes nothing';
  assert record_care_tick(fay, 'sheets', today - 4, 1) = 1, 'Fay: due on the day it changed ticks';
  assert record_care_tick(fay, 'sheets', today - 4, 1) = 0, 'Fay: and once only';
end $$;

-- ---------------------------------------------------------------- care starts
-- Filled once by the migration for everyone with a Pillow on record, run
-- again here over these fixtures (it is idempotent). Cy's account has
-- Shopify-era orders, imported 50 days ago: her pillow and Dan's start then,
-- whatever Dan's fittings say. Gus has no Shopify-era order: his earliest
-- fitting, not the newer one. Hal has only a Staff link. Ed is on no record.
-- Fay already has a start: it is kept.
insert into customers (id, email, first_name) values
  ('06060606-0000-4000-8000-000000000007', 'gus@assertactivity.test', 'Gus'),
  ('06060606-0000-4000-8000-000000000008', 'hal@assertactivity.test', 'Hal');
insert into customer_pillows (customer_id, sleeper_id, pillow_size, linked_at) values
  ('06060606-0000-4000-8000-000000000007', null, 'M', now() - interval '5 days'),
  ('06060606-0000-4000-8000-000000000008', null, 'L', now() - interval '15 days');
insert into customer_fittings (customer_id, sleeper_id, source, created_customer, fitted_at) values
  ('06060606-0000-4000-8000-000000000007', null, 'staff', false, now() - interval '60 days'),
  ('06060606-0000-4000-8000-000000000007', null, 'staff', false, now() - interval '10 days');
update migrated_customers set imported_at = now() - interval '50 days' where customer_id = '06060606-0000-4000-8000-000000000004';
insert into care_starts (customer_id, sleeper_id, starts_on, source)
values ('06060606-0000-4000-8000-000000000006', null, '2026-01-02', 'linked');

\i :target

do $$
declare
  today constant date := (now() at time zone 'Asia/Singapore')::date;
  got   text[];
begin
  select array_agg(c.first_name || coalesce('/' || s.name, '') || ' ' || cs.source || ' ' || (today - cs.starts_on) order by c.first_name, s.name nulls first)
    into got
    from care_starts cs
    join customers c on c.id = cs.customer_id
    left join customer_sleepers s on s.id = cs.sleeper_id
   where c.email like '%@assertactivity.test';
  assert got = array['Cy imported 50', 'Cy/Dan imported 50', 'Fay linked ' || (today - date '2026-01-02'), 'Gus fitted 60', 'Hal linked 15'],
         'care starts: ' || array_to_string(got, ', ');
end $$;

-- The backfill writes person rows only, never a pillow row.
do $$
begin
  assert not exists (select 1 from care_starts where order_item_id is not null or unit is not null), 'the backfill wrote a pillow row';
end $$;

-- The server's own write, as the service role: insert, on conflict do
-- nothing. Gus's start on record stays; two pillows of his get a row each,
-- naming no person; a second row for the same pillow is not kept. Changing a
-- start is refused.
set role service_role;
insert into care_starts (customer_id, sleeper_id, order_item_id, unit, starts_on, source) values
  ('06060606-0000-4000-8000-000000000007', null, null, null, (now() at time zone 'Asia/Singapore')::date, 'linked'),
  ('06060606-0000-4000-8000-000000000007', null, '06060606-2000-4000-8000-000000000001', 1, (now() at time zone 'Asia/Singapore')::date - 3, 'delivered'),
  ('06060606-0000-4000-8000-000000000007', null, '06060606-2000-4000-8000-000000000001', 2, (now() at time zone 'Asia/Singapore')::date - 3, 'delivered')
on conflict (customer_id, sleeper_id, order_item_id, unit) do nothing;
insert into care_starts (customer_id, sleeper_id, order_item_id, unit, starts_on, source) values
  ('06060606-0000-4000-8000-000000000007', null, '06060606-2000-4000-8000-000000000001', 1, (now() at time zone 'Asia/Singapore')::date, 'delivered')
on conflict (customer_id, sleeper_id, order_item_id, unit) do nothing;
do $$
begin
  begin
    update care_starts set starts_on = starts_on + 1 where customer_id = '06060606-0000-4000-8000-000000000007';
    raise exception 'service_role changed a start';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$
declare
  gus   constant uuid := '06060606-0000-4000-8000-000000000007';
  item  constant uuid := '06060606-2000-4000-8000-000000000001';
  today constant date := (now() at time zone 'Asia/Singapore')::date;
  got   text[];
begin
  select array_agg(coalesce(cs.unit::text, 'on record') || ' ' || cs.source || ' ' || (today - cs.starts_on) order by cs.unit nulls first)
    into got
    from care_starts cs
   where cs.customer_id = gus;
  assert got = array['on record fitted 60', '1 delivered 3', '2 delivered 3'], 'care starts kept: ' || array_to_string(got, ', ');
  assert pg_temp.refused(format('insert into care_starts (customer_id, order_item_id, starts_on, source) values (%L, %L, %L, %L)',
                                gus, item, today, 'delivered')), 'a pillow row with no unit';
  assert pg_temp.refused(format('insert into care_starts (customer_id, sleeper_id, starts_on, source) values (%L, %L, %L, %L)',
                                '06060606-0000-4000-8000-000000000005', null, today, 'delivered')), 'a start on record that is a delivery';
  assert pg_temp.refused(format('insert into care_starts (customer_id, order_item_id, unit, starts_on, source) values (%L, %L, %L, %L, %L)',
                                gus, item, 3, today - 60, 'fitted')), 'a pillow row that is not a delivery';
  assert pg_temp.refused(format('insert into care_starts (customer_id, sleeper_id, order_item_id, unit, starts_on, source) values (%L, %L, %L, %L, %L, %L)',
                                '06060606-0000-4000-8000-000000000004', '06060606-7000-4000-8000-000000000001', item, 4, today - 3, 'delivered')), 'a pillow row that names a person';
end $$;

-- ---------------------------------------------------------------- sleep
do $$
declare
  ann   constant uuid := '06060606-0000-4000-8000-000000000001';
  pat   constant uuid := '06060606-0000-4000-8000-000000000003';
  today constant date := (now() at time zone 'Asia/Singapore')::date;
begin
  assert log_sleep_night(ann, today - 1, '23:30', '07:00', 'just_right') = 1, 'last night pays 1';
  assert log_sleep_night(ann, today - 1, '23:45', '07:15', 'too_high') = 0, 'an edit pays nothing';
  assert (select row(bedtime, woke_at, feel)::text from sleep_nights where customer_id = ann and night = today - 1)
         = '(23:45:00,07:15:00,too_high)', 'the edit is saved';
  assert log_sleep_night(ann, today - 2, '22:00', '06:30', null) = 1, 'the night before pays 1, with no feel';
  assert pg_temp.refused(format('select log_sleep_night(%L, %L, %L, %L, null)', ann, today, '22:00', '06:00')), 'tonight';
  assert pg_temp.refused(format('select log_sleep_night(%L, %L, %L, %L, null)', ann, today - 3, '22:00', '06:00')), 'three nights ago';
  assert pg_temp.refused(format('select log_sleep_night(%L, %L, %L, %L, %L)', ann, today - 1, '22:00', '06:00', 'great')), 'not a feel';
  assert pg_temp.refused(format('select log_sleep_night(%L, %L, null, %L, null)', ann, today - 1, '06:00')), 'no bedtime';

  delete from sleep_nights where customer_id = ann;
  assert not exists (select 1 from sleep_nights where customer_id = ann), 'the log is deleted';
  assert log_sleep_night(ann, today - 1, '23:30', '07:00', 'just_right') = 0, 'a deleted night never pays again';
  assert exists (select 1 from sleep_nights where customer_id = ann and night = today - 1), 'but it is logged again';
  assert (select count(*) from t_act where who = 'Ann' and kind = 'sleep_logged') = 2, 'two nights, two entries';
  assert not exists (select 1 from t_act where kind = 'sleep_logged' and note is not null), 'a sleep entry carries nothing of the log';

  update site_settings set value = 'false' where key = 'points_enabled';
  assert log_sleep_night(pat, today - 1, '23:00', '07:00', null) = 0, 'Points off: nothing';
  update site_settings set value = 'true' where key = 'points_enabled';
  assert log_sleep_night(pat, today - 2, '23:00', '07:00', null) = 0, 'a partner: nothing';
  assert (select count(*) from sleep_nights where customer_id = pat) = 2, 'both nights are logged';
end $$;

-- ---------------------------------------------------------------- visits
do $$
declare
  b1 constant uuid := '06060606-3000-4000-8000-000000000001';
  b2 constant uuid := '06060606-3000-4000-8000-000000000002';
  b3 constant uuid := '06060606-3000-4000-8000-000000000003';
begin
  assert grant_visit_attended(b1) = 0, 'booked: nothing';
  assert grant_visit_attended(b3) = 0, 'no show: nothing';
  update readjustment_bookings set status = 'attended' where id = b1;
  assert grant_visit_attended(b1) = 50, 'attended: 50';
  assert grant_visit_attended(b1) = 0, 'a second Attended pays nothing';
  update readjustment_bookings set status = 'no_show' where id = b1;
  update readjustment_bookings set status = 'attended' where id = b1;
  assert grant_visit_attended(b1) = 0, 'attended, no show, attended again: nothing more';
  assert grant_visit_attended(b2) = 0, 'a partner: nothing';
  assert grant_visit_attended('ffffffff-0000-4000-8000-000000000000') = 0, 'no such booking';
  update readjustment_bookings set status = 'attended' where id = b3;
  update site_settings set value = '0' where key = 'points_visit';
  assert grant_visit_attended(b3) = 0, 'an amount of 0: nothing';
  update site_settings set value = '50' where key = 'points_visit';
  assert (select count(*) from t_act where kind = 'visit_attended') = 1, 'one visit entry';
  assert (select activity_key from t_act where kind = 'visit_attended') = b1::text, 'keyed by the booking';
end $$;

-- ---------------------------------------------------------------- reviews
do $$
declare
  r1  constant uuid := '06060606-4000-4000-8000-000000000001';
  r2  constant uuid := '06060606-4000-4000-8000-000000000002';
  bo_r constant uuid := '06060606-4000-4000-8000-000000000010';
begin
  assert grant_review_checked(r1) = 0, 'pending: nothing';
  update product_reviews set status = 'approved' where id = r1;
  assert grant_review_checked(r1) = 100, 'approved, two stars: 100';
  assert grant_review_checked(r1) = 0, 'the same review again: nothing';
  update product_reviews set status = 'approved' where id = r2;
  assert grant_review_checked(r2) = 0, 'a second approved review of the same product: nothing';
  assert grant_review_checked('06060606-4000-4000-8000-000000000003') = 0, 'no order: nothing';
  assert grant_review_checked('06060606-4000-4000-8000-000000000004') = 0, 'another product: nothing';
  assert grant_review_checked('06060606-4000-4000-8000-000000000005') = 0, 'rejected: nothing';
  assert grant_review_checked('06060606-4000-4000-8000-000000000006') = 0, 'someone else''s order: nothing';
  assert grant_review_checked('06060606-4000-4000-8000-000000000007') = 0, 'a partner: nothing';
  assert grant_review_checked('06060606-4000-4000-8000-000000000008') = 0, 'an unpaid order: nothing';
  assert grant_review_checked('06060606-4000-4000-8000-000000000009') = 0, 'a Basic review on an order of Premium pillows: nothing';
  update product_reviews set status = 'approved' where id = '06060606-4000-4000-8000-000000000005';
  assert grant_review_checked('06060606-4000-4000-8000-000000000005') = 100, 'the Mbolster, approved later: another product, 100';
  update site_settings set value = 'false' where key = 'points_enabled';
  assert grant_review_checked(bo_r) = 0, 'Points off: nothing';
  update site_settings set value = 'true' where key = 'points_enabled';
  update site_settings set value = '0' where key = 'points_review';
  assert grant_review_checked(bo_r) = 0, 'an amount of 0: nothing';
  update site_settings set value = '100' where key = 'points_review';
  assert (select count(*) from t_act where kind = 'review_checked') = 2, 'two review entries, both Ann''s';
  assert (select array_agg(note order by note) from t_act where kind = 'review_checked')
         = array['Review of the Mbolster', 'Review of the Premium Mpillow'], 'the notes name the products';
end $$;

-- ---------------------------------------------------------------- google
do $$
declare
  ann constant uuid := '06060606-0000-4000-8000-000000000001';
  pat constant uuid := '06060606-0000-4000-8000-000000000003';
begin
  assert grant_google_review_linked(ann) = 0, 'no link yet: nothing';
  perform link_google_review('06060606-5000-4000-8000-000000000001', ann, 'manual', null);
  assert grant_google_review_linked(ann) = 50, 'linked, one star: 50';
  perform link_google_review('06060606-5000-4000-8000-000000000002', ann, 'manual', null);
  assert grant_google_review_linked(ann) = 0, 'a second Google link pays nothing';
  perform link_google_review('06060606-5000-4000-8000-000000000003', pat, 'manual', null);
  assert grant_google_review_linked(pat) = 0, 'a partner: nothing';
  assert (select count(*) from t_act where kind = 'google_review_linked') = 1, 'one Google entry';
end $$;

-- ---------------------------------------------------------------- milestone
do $$
declare
  ann constant uuid := '06060606-0000-4000-8000-000000000001';
  v_activity integer;
begin
  select sum(points) into v_activity from t_act where who = 'Ann';
  assert v_activity = (3 + 6 + 5 + 5 + 3 + 3 + 3) + (5 + 5) + 2 + 50 + (100 + 100) + 50, 'Ann''s activity points: ' || v_activity;
  assert (select earned from points_milestone_progress where customer_id = ann) = 100, 'activity points never move the Milestone bonus bar';
  assert grant_milestone_bonuses_for(ann) = 0, 'no milestone bonus from activity points';
  assert (select available from points_balance(ann)) = 100 + v_activity, 'activity points are usable at once';
end $$;

-- ---------------------------------------------------------------- the races
create temp table race_sql (name text primary key, q text, q2 text, pays integer, refused text);
insert into race_sql values
  ('tick', format('select record_care_tick(%L, %L, %L, 1)', '06060606-0000-4000-8000-000000000002', 'sheets',
                  (now() at time zone 'Asia/Singapore')::date - 1), null, 1, null),
  ('round', format('select record_care_tick(%L, %L, %L, 1)', '06060606-0000-4000-8000-000000000002', 'case',
                   (now() at time zone 'Asia/Singapore')::date - 9),
            format('select record_care_tick(%L, %L, %L, 1)', '06060606-0000-4000-8000-000000000002', 'case',
                   (now() at time zone 'Asia/Singapore')::date - 3), 2, null),
  ('whole', format('select record_care_tick(%L, %L, %L, 1)', '06060606-0000-4000-8000-000000000002', 'whole',
                   (now() at time zone 'Asia/Singapore')::date - 30),
            format('select record_care_tick(%L, %L, %L, 1)', '06060606-0000-4000-8000-000000000002', 'whole',
                   (now() at time zone 'Asia/Singapore')::date - 9), 5, '%a whole wash was ticked fewer than 300 days from%'),
  ('sleep', format('select log_sleep_night(%L, %L, %L, %L, null)', '06060606-0000-4000-8000-000000000002',
                   (now() at time zone 'Asia/Singapore')::date - 1, '23:00', '07:00'), null, 1, null);
create temp table race_result (name text, pays integer, first integer, second integer, waited boolean, error text, refused text);

do $$
declare
  conn text := format('host=%s port=%s dbname=%s user=%s',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'),
    current_database(), current_user);
  r      record;
  v_a    integer;
  v_b    integer;
  v_busy boolean;
  v_err  text;
begin
  for r in select * from race_sql order by name loop
    perform dblink_connect('a', conn);
    perform dblink_connect('b', conn);
    perform dblink_exec('a', 'begin');
    perform dblink_exec('b', 'begin');
    select t.g into v_a from dblink('a', r.q) as t(g integer);
    perform dblink_send_query('b', coalesce(r.q2, r.q));
    perform pg_sleep(0.5);
    v_busy := dblink_is_busy('b') = 1;
    perform dblink_exec('a', 'commit');
    v_b := null;
    select t.g into v_b from dblink_get_result('b', false) as t(g integer);
    v_err := dblink_error_message('b');
    perform t.g from dblink_get_result('b', false) as t(g integer);
    perform dblink_exec('b', 'commit');
    perform dblink_disconnect('a');
    perform dblink_disconnect('b');
    insert into race_result values (r.name, r.pays, v_a, v_b, v_busy, v_err, r.refused);
  end loop;
end $$;

do $$
declare
  r record;
begin
  for r in select * from race_result loop
    assert r.waited, 'race ' || r.name || ': the second did not wait on the first';
    assert r.first = r.pays, 'race ' || r.name || ': the first pays, ' || r.first;
    if r.refused is null then
      assert r.second = 0 and r.error = 'OK', 'race ' || r.name || ': the second pays nothing, ' || coalesce(r.second::text, r.error);
    else
      assert r.second is null and r.error like r.refused,
             'race ' || r.name || ': the second is refused, ' || coalesce(r.second::text, r.error);
    end if;
  end loop;
  assert (select count(*) from race_result) = 4, 'every race ran';
  assert (select count(*) from t_act where who = 'Bo') = 4, 'races: Bo has one sheets, one case, one whole and one night entry';
  assert (select array_agg(due_on) from care_ticks where customer_id = '06060606-0000-4000-8000-000000000002' and task = 'whole')
         = array[(now() at time zone 'Asia/Singapore')::date - 30], 'race whole: only the first whole wash is ticked';
  assert (select count(*) from care_ticks where customer_id = '06060606-0000-4000-8000-000000000002' and task = 'case') = 1,
         'race round: one case tick of the two days';
end $$;

-- ---------------------------------------------------------------- approve and pay at once
-- approve_shop_review() moves a review into approved and pays in one
-- transaction: a grant that fails leaves the review as it was, so approving
-- it again pays. It never moves a review already approved.
do $$
declare
  bo_r constant uuid := '06060606-4000-4000-8000-000000000010';
  basic_on_premium constant uuid := '06060606-4000-4000-8000-000000000009';
begin
  update product_reviews set status = 'pending' where id = bo_r;
  begin
    create or replace function grant_review_checked(p_review_id uuid) returns integer
      language plpgsql as $f$ begin raise exception 'grant down'; end $f$;
    perform approve_shop_review(bo_r, array['pending']);
    raise exception 'approve_shop_review went on past a failed grant';
  exception when others then
    assert sqlerrm = 'grant down', 'the failed grant is what stopped it: ' || sqlerrm;
  end;
  assert (select status::text from product_reviews where id = bo_r) = 'pending', 'a failed grant leaves the review pending';
  assert not exists (select 1 from t_act where who = 'Bo' and kind = 'review_checked'), 'and pays nothing';
  assert approve_shop_review(bo_r, array['pending']) = 100, 'approving it again pays';
  assert (select status::text from product_reviews where id = bo_r) = 'approved', 'and approves it';
  assert approve_shop_review(bo_r, array['pending', 'rejected', 'approved']) is null, 'never from approved';
  assert (select count(*) from t_act where who = 'Bo' and kind = 'review_checked') = 1, 'one entry for Bo''s review';

  update product_reviews set status = 'rejected' where id = basic_on_premium;
  assert approve_shop_review(basic_on_premium, array['pending']) is null, 'only from the statuses given';
  assert (select status::text from product_reviews where id = basic_on_premium) = 'rejected', 'so it stays rejected';
  assert approve_shop_review(basic_on_premium, array['pending', 'rejected']) = 0, 'from rejected, paying nothing for a product the Order lacks';
  assert (select status::text from product_reviews where id = basic_on_premium) = 'approved', 'and approved all the same';
  assert approve_shop_review('ffffffff-0000-4000-8000-000000000000', array['pending']) is null, 'no such review';
end $$;

select 'activity points ok';
