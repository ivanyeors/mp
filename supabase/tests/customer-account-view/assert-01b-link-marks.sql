-- PRD-customer-account-view slice 01b: the backfill of the marks a Staff link
-- leaves on a Result (20261218210000_result_link_marks.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied (never production). It prints `link marks ok`.
-- ./scripts/check-result-link-marks-sql.sh does all of it. Everything runs in
-- one transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

-- Every row was last changed long ago: the backfill must leave updated_at and
-- last_moved_at as they are. Drafts (status null) are the rows whose data the
-- moved trigger watches; the held anchor 08 awaits a card (no PaymentIntent),
-- whose request lapses by updated_at.
insert into mp_config_responses
  (id, paired_build_id, status, authorized_amount, customer_email, customer_phone, data, updated_at, last_moved_at) values
  ('00000000-0000-4000-80c1-0000000b0001', null, null, null, 'grace@x.test', '+6591110000', '{"name": "Mum"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b0002', null, null, null, ' Grace@X.test ', null, '{"name": "Mum"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b0003', null, null, null, 'mum@x.test', '+6591234567', '{"name": "Mum"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b0004', null, null, null, 'grace@x.test', null, '{"name": "Grace"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b0005', null, null, null, 'grace@x.test', '+6591110000', '{"name": "Mum", "linkedEmail": "kept@x.test"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b0006', null, null, null, 'grace@x.test', null, '{"name": "Mum"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b0007', null, null, null, 'grace@x.test', null, '{"name": "Mum"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  -- linked, then a later hold paired an Mbolster made with the email it showed
  ('00000000-0000-4000-80c1-0000000b0008', '00000000-0000-4000-80c1-0000000b0008', 'held', 39150, 'grace@x.test', '+6591110000', '{"name": "Mum"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b0009', '00000000-0000-4000-80c1-0000000b0008', 'held', null, ' Grace@X.test ', '+6591110000', '{"name": "Mum", "product": "mbolster"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  -- linked, then paired an Mbolster under Mum's own email
  ('00000000-0000-4000-80c1-0000000b000a', '00000000-0000-4000-80c1-0000000b000a', null, null, 'grace@x.test', null, '{"name": "Mum"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b000b', '00000000-0000-4000-80c1-0000000b000a', null, null, 'mum@x.test', null, '{"name": "Mum", "product": "mbolster"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  -- never linked: its Mbolster has the same email and no mark to take
  ('00000000-0000-4000-80c1-0000000b000c', '00000000-0000-4000-80c1-0000000b000c', null, null, 'grace@x.test', null, '{"name": "Grace"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-4000-80c1-0000000b000d', '00000000-0000-4000-80c1-0000000b000c', null, null, 'grace@x.test', null, '{"name": "Grace", "product": "mbolster"}', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z');

insert into admin_audit_log (action, entity_type, entity_id, before, after) values
  -- main's shape: one Result linked, its email and phone set
  ('result.customer_link', 'result', '00000000-0000-4000-80c1-0000000b0001',
   '{"customer_id": null, "customer_email": "mum@x.test"}',
   '{"customer_id": "c-grace", "customer_email": "grace@x.test", "customer_phone": "+6591110000", "created": false, "marketing_box": false}'),
  -- slice 01's shape, the email given to a Result that had none
  ('result.customer_link', 'result', '00000000-0000-4000-80c1-0000000b0002',
   '{"customer_id": null, "customer_email": null, "customer_phone": null}',
   '{"customer_id": "c-grace", "customer_email": "grace@x.test", "created": false, "marketing_box": false, "pair": []}'),
  -- taken back since: the email and phone are Mum's own again
  ('result.customer_link', 'result', '00000000-0000-4000-80c1-0000000b0003',
   '{"customer_id": null, "customer_email": "mum@x.test"}',
   '{"customer_id": "c-grace", "customer_email": "grace@x.test", "customer_phone": "+6591110000", "created": false, "marketing_box": false}'),
  -- already Grace's own email: the link did not change it
  ('result.customer_link', 'result', '00000000-0000-4000-80c1-0000000b0004',
   '{"customer_id": null, "customer_email": "Grace@x.test"}',
   '{"customer_id": "c-grace", "customer_email": "grace@x.test", "created": false, "marketing_box": false}'),
  -- a mark already there is left as it is
  ('result.customer_link', 'result', '00000000-0000-4000-80c1-0000000b0005',
   '{"customer_id": null, "customer_email": "mum@x.test"}',
   '{"customer_id": "c-grace", "customer_email": "grace@x.test", "customer_phone": "+6591110000", "created": false, "marketing_box": false}'),
  -- a held Result whose email the link could not change: after has no email
  ('result.customer_link', 'result', '00000000-0000-4000-80c1-0000000b0006',
   '{"customer_id": null, "customer_email": "grace@x.test"}',
   '{"customer_id": "c-grace", "created": false, "marketing_box": false}'),
  -- another action on the Result is not a link
  ('result.cancel', 'result', '00000000-0000-4000-80c1-0000000b0007',
   '{"customer_email": "mum@x.test"}',
   '{"customer_email": "grace@x.test"}'),
  -- main's shape, on the two anchors a later hold paired
  ('result.customer_link', 'result', '00000000-0000-4000-80c1-0000000b0008',
   '{"customer_id": null, "customer_email": "mum@x.test"}',
   '{"customer_id": "c-grace", "customer_email": "grace@x.test", "customer_phone": "+6591110000", "created": false, "marketing_box": false}'),
  ('result.customer_link', 'result', '00000000-0000-4000-80c1-0000000b000a',
   '{"customer_id": null, "customer_email": "mum@x.test"}',
   '{"customer_id": "c-grace", "customer_email": "grace@x.test", "created": false, "marketing_box": false}');

\ir ../../migrations/20261218210000_result_link_marks.sql
\ir ../../migrations/20261218210000_result_link_marks.sql

do $$
declare
  d jsonb;
  s text;
begin
  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0001';
  assert d = '{"name": "Mum", "linkedEmail": "grace@x.test", "linkedPhone": "+6591110000"}',
    format('linked on main: both marks, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0002';
  assert d = '{"name": "Mum", "linkedEmail": "grace@x.test"}',
    format('email given to a Result with none, matched trimmed and lower-cased, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0003';
  assert d = '{"name": "Mum"}', format('taken back since: no mark, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0004';
  assert d = '{"name": "Grace"}', format('the link did not change the email: no mark, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0005';
  assert d = '{"name": "Mum", "linkedEmail": "kept@x.test", "linkedPhone": "+6591110000"}',
    format('an existing mark is kept, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0006';
  assert d = '{"name": "Mum"}', format('a link that set no email: no mark, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0007';
  assert d = '{"name": "Mum"}', format('not a link entry: no mark, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0008';
  assert d = '{"name": "Mum", "linkedEmail": "grace@x.test", "linkedPhone": "+6591110000"}',
    format('linked anchor of a later pair: both marks, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b0009';
  assert d = '{"name": "Mum", "product": "mbolster", "linkedEmail": "grace@x.test", "linkedPhone": "+6591110000"}',
    format('its Mbolster, same email trimmed and lower-cased: the anchor''s marks, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b000a';
  assert d = '{"name": "Mum", "linkedEmail": "grace@x.test"}', format('linked anchor: its email mark, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b000b';
  assert d = '{"name": "Mum", "product": "mbolster"}', format('an Mbolster under another email: no mark, got %s', d);

  select data into d from mp_config_responses where id = '00000000-0000-4000-80c1-0000000b000d';
  assert d = '{"name": "Grace", "product": "mbolster"}', format('the Mbolster of a Result never linked: no mark, got %s', d);

  select string_agg(format('%s updated_at %s last_moved_at %s', id, updated_at, last_moved_at), '; ') into s
  from mp_config_responses
  where id::text like '00000000-0000-4000-80c1-0000000b%'
    and (updated_at <> '2026-01-01T00:00:00Z' or last_moved_at <> '2026-01-02T00:00:00Z');
  assert s is null, format('the backfill moved a Result''s dates: %s', s);

  select string_agg(tgname, ', ') into s
  from pg_trigger
  where tgrelid = 'public.mp_config_responses'::regclass
    and tgname in ('trg_mp_config_responses_updated_at', 'trg_stamp_result_moved')
    and tgenabled <> 'O';
  assert s is null, format('left off after the backfill: %s', s);
  assert (select count(*) from pg_trigger
          where tgrelid = 'public.mp_config_responses'::regclass
            and tgname in ('trg_mp_config_responses_updated_at', 'trg_stamp_result_moved')) = 2,
    'both date triggers still exist';
end $$;

rollback;

select 'link marks ok';
