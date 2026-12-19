-- An archived Result comes out of the archive when an Order claims it
-- (unarchive_moved_result, 20261206120000_result_archive.sql). Recording a
-- Dropped Result as paid in store relies on it to show the Result under Done
-- (ADR 0069), on the paid and the unpaid path alike. Asserted against real
-- Postgres with every migration applied (scripts/check-dropped-filter-sql.sh).
-- A throwaway local database only, never a real project. Prints one line,
-- `result archive sql ok`.
--
--   CLAIMED  archived, Did not pay: the claim sets awaiting_payment and the Order
--   PAID     archived, claimed and then settled as captured
--   TOUCHED  archived, an edit that moves nothing: stays archived

insert into public.orders (id, order_number, email, subtotal, total, shipping_address) values
  ('0a2c0000-1000-4000-8000-000000000001', 'ARC-1', 'ada@example.com', 436, 436, '{}'::jsonb),
  ('0a2c0000-1000-4000-8000-000000000002', 'ARC-2', 'ada@example.com', 436, 436, '{}'::jsonb);

insert into public.mp_config_responses (id, status, assigned_at, archived_at) values
  ('0a2c0000-0000-4000-8000-000000000001', 'held', now() - interval '20 days', now() - interval '9 days'),
  ('0a2c0000-0000-4000-8000-000000000002', 'held', now() - interval '20 days', now() - interval '9 days'),
  ('0a2c0000-0000-4000-8000-000000000003', 'held', now() - interval '20 days', now() - interval '9 days');

update public.mp_config_responses
   set status = 'awaiting_payment', order_id = '0a2c0000-1000-4000-8000-000000000001'
 where id = '0a2c0000-0000-4000-8000-000000000001' and status = 'held';

update public.mp_config_responses
   set status = 'awaiting_payment', order_id = '0a2c0000-1000-4000-8000-000000000002'
 where id = '0a2c0000-0000-4000-8000-000000000002' and status = 'held';
update public.mp_config_responses set status = 'captured' where id = '0a2c0000-0000-4000-8000-000000000002';

update public.mp_config_responses set data = '{"name":"Ada"}'::jsonb where id = '0a2c0000-0000-4000-8000-000000000003';

do $$
begin
  assert (select archived_at is null from public.mp_config_responses where id = '0a2c0000-0000-4000-8000-000000000001'),
    'CLAIMED: the claim takes it out of the archive';
  assert (select archived_at is null from public.mp_config_responses where id = '0a2c0000-0000-4000-8000-000000000002'),
    'PAID: out of the archive once paid';
  assert (select archived_at is not null from public.mp_config_responses where id = '0a2c0000-0000-4000-8000-000000000003'),
    'TOUCHED: an edit that moves nothing keeps it archived';
end $$;

select 'result archive sql ok';
