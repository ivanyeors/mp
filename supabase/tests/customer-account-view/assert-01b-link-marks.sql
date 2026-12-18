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

insert into mp_config_responses (id, customer_email, customer_phone, data) values
  ('00000000-0000-4000-80c1-0000000b0001', 'grace@x.test', '+6591110000', '{"name": "Mum"}'),
  ('00000000-0000-4000-80c1-0000000b0002', ' Grace@X.test ', null, '{"name": "Mum"}'),
  ('00000000-0000-4000-80c1-0000000b0003', 'mum@x.test', '+6591234567', '{"name": "Mum"}'),
  ('00000000-0000-4000-80c1-0000000b0004', 'grace@x.test', null, '{"name": "Grace"}'),
  ('00000000-0000-4000-80c1-0000000b0005', 'grace@x.test', '+6591110000', '{"name": "Mum", "linkedEmail": "kept@x.test"}'),
  ('00000000-0000-4000-80c1-0000000b0006', 'grace@x.test', null, '{"name": "Mum"}'),
  ('00000000-0000-4000-80c1-0000000b0007', 'grace@x.test', null, '{"name": "Mum"}');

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
   '{"customer_email": "grace@x.test"}');

\ir ../../migrations/20261218210000_result_link_marks.sql
\ir ../../migrations/20261218210000_result_link_marks.sql

do $$
declare
  d jsonb;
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
end $$;

rollback;

select 'link marks ok';
