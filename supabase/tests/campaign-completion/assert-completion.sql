-- PRD-campaign-completion (ADR 0073): a completed campaign sends no more, and
-- its final results are written once, asserted against real Postgres
-- (20261221150000_campaign_completion.sql).
--
-- Run from the repository root against a database with every migration
-- applied (a throwaway local one, never production). It prints one line,
-- `campaign completion ok`:
--
--   psql -d <db> -v ON_ERROR_STOP=1 -q -X -t -A -f supabase/tests/campaign-completion/assert-completion.sql
--
-- Everything runs in one transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
begin
  -- Server-only, as every campaign table.
  assert not has_table_privilege('anon', 'public.email_campaign_final_results', 'select'), 'anon reads no final results';
  assert not has_table_privilege('authenticated', 'public.email_campaign_final_results', 'select'), 'nor a signed-in user';
  assert has_table_privilege('service_role', 'public.email_campaign_final_results', 'select'), 'the server reads them';
  assert has_table_privilege('service_role', 'public.email_campaign_final_results', 'insert'), 'and writes them';
  assert not has_table_privilege('service_role', 'public.email_campaign_final_results', 'update'), 'but never changes them';
  assert not has_table_privilege('service_role', 'public.email_campaign_final_results', 'delete'), 'or deletes them';
  assert not has_function_privilege('authenticated', 'public.freeze_email_campaign_results(uuid)', 'execute'), 'nobody signed in freezes';
  assert (select relrowsecurity from pg_class where oid = 'public.email_campaign_final_results'::regclass), 'RLS on';
end $$;

-- ── Completing: only a started campaign, once, for good ──────────────────
do $$
declare
  v_draft uuid;
  v_camp  uuid;
  r       email_campaigns%rowtype;
  v_at    timestamptz;
begin
  insert into email_campaigns (name, subject, body, audience) values ('assert-cc draft', 'S', 'B', 'subscribed') returning id into v_draft;
  begin
    update email_campaigns set completed_at = now() where id = v_draft;
    assert false, 'a draft cannot be completed';
  exception when check_violation then null;
  end;

  insert into email_campaigns (name, subject, body, audience) values ('assert-cc started', 'S', 'B', 'subscribed') returning id into v_camp;
  update email_campaigns set locked_at = now() - interval '3 days' where id = v_camp;
  update email_campaigns
     set keep_sending = true,
         keep_sending_daily_cap = 5,
         keep_sending_segments = '{"10101010-0000-4000-8000-0000000000a1": {"filters": {}, "filters_version": 1}}'::jsonb
   where id = v_camp;
  update email_campaigns set holdout_at = now(), keep_sending_paused_at = now(), keep_sending_paused_reason = 'a test' where id = v_camp;

  -- A date sent from outside is not believed: the database's clock is.
  update email_campaigns set completed_at = now() - interval '400 days' where id = v_camp;
  select * into r from email_campaigns where id = v_camp;
  assert r.completed_at between now() and clock_timestamp(), 'completed on the database clock, not the one sent';
  assert not r.keep_sending and r.holdout_at is null and r.keep_sending_paused_at is null
     and r.keep_sending_paused_reason is null and r.keep_sending_segments is null,
    'completing turns keep sending and the holdout off';
  v_at := r.completed_at;

  begin
    update email_campaigns set completed_at = null where id = v_camp;
    assert false, 'completion is not undone';
  exception when check_violation then null;
  end;
  begin
    update email_campaigns set completed_at = now() + interval '1 day' where id = v_camp;
    assert false, 'completion is not moved';
  exception when check_violation then null;
  end;
  begin
    update email_campaigns set keep_sending = true where id = v_camp;
    assert false, 'a completed campaign does not keep sending';
  exception when check_violation then null;
  end;
  begin
    update email_campaigns set subject = 'Changed' where id = v_camp;
    assert false, 'its email stays fixed';
  exception when check_violation then null;
  end;
  -- Its name can still change, and that leaves the completion alone.
  update email_campaigns set name = 'assert-cc renamed' where id = v_camp;
  assert (select completed_at from email_campaigns where id = v_camp) = v_at, 'a rename keeps the completion';
end $$;

-- ── Archiving a started campaign completes it; a draft's does not ────────
do $$
declare
  v_draft uuid;
  v_camp  uuid;
  r       email_campaigns%rowtype;
begin
  insert into email_campaigns (name, subject, body, audience) values ('assert-cc archive draft', 'S', 'B', 'subscribed') returning id into v_draft;
  update email_campaigns set archived_at = now() where id = v_draft;
  assert (select completed_at from email_campaigns where id = v_draft) is null, 'an archived draft is not completed';

  insert into email_campaigns (name, subject, body, audience) values ('assert-cc archive started', 'S', 'B', 'subscribed') returning id into v_camp;
  update email_campaigns set locked_at = now() where id = v_camp;
  update email_campaigns set keep_sending = true where id = v_camp;
  update email_campaigns set archived_at = now() where id = v_camp;
  select * into r from email_campaigns where id = v_camp;
  assert r.completed_at between now() and clock_timestamp() and not r.keep_sending, 'archiving a started campaign completes it and stops keep sending';
end $$;

-- ── Nothing is claimed after completion ──────────────────────────────────
do $$
declare
  v_camp uuid;
  ann    uuid;
  bea    uuid;
  cal    uuid;
  s_ann  uuid;
  s_bea  uuid;
  r      record;
begin
  insert into email_campaigns (name, subject, body, audience) values ('assert-cc claims', 'S', 'B', 'subscribed') returning id into v_camp;
  update email_campaigns set locked_at = now() where id = v_camp;
  insert into customers (email, first_name, marketing_email, marketing_email_source, marketing_email_updated_at) values
    ('ann@assertcc.test', 'Ann', 'subscribed', 'account', now() - interval '200 days') returning id into ann;
  insert into customers (email, first_name, marketing_email, marketing_email_source, marketing_email_updated_at) values
    ('bea@assertcc.test', 'Bea', 'subscribed', 'account', now() - interval '200 days') returning id into bea;
  insert into customers (email, first_name, marketing_email, marketing_email_source, marketing_email_updated_at) values
    ('cal@assertcc.test', 'Cal', 'subscribed', 'account', now() - interval '200 days') returning id into cal;

  -- Ann is claimed before, and her email goes out after: it counts.
  select send_id into s_ann from claim_marketing_campaign_send(ann, v_camp, 'w1');
  assert s_ann is not null, 'claimed before completion';
  -- Bea's send failed before.
  select send_id into s_bea from claim_marketing_campaign_send(bea, v_camp, 'w1');
  perform finish_campaign_send(s_bea, false, null, 'a test failure');

  update email_campaigns set completed_at = now() where id = v_camp;

  perform finish_campaign_send(s_ann, true, 're_cc_ann');
  assert (select status from customer_campaign_sends where id = s_ann) = 'sent', 'a send claimed before completion still finishes';

  select * into r from claim_marketing_campaign_send(cal, v_camp, 'w2');
  assert r.send_id is null and r.blocker = 'campaign_completed', 'a new wave claims nobody';
  select * into r from claim_marketing_campaign_send(bea, v_camp, 'w2', true);
  assert r.send_id is null and r.blocker = 'campaign_completed', 'a failed send is not retried';
  assert (select status from customer_campaign_sends where id = s_bea) = 'failed', 'the failure stays recorded';
  assert marketing_campaign_blocker(cal, v_camp) = 'campaign_completed', 'the rule says why';
  assert not exists (select 1 from customer_campaign_sends where customer_id = cal), 'Cal has no row';
end $$;

-- ── An email going out at completion keeps its results open ──────────────
-- The claim commits before the completion (the share lock), but the email
-- is marked sent after it. Its 30 days count from its claim, so the final
-- results never miss it; a send stuck pending for good does not hold them.
do $$
declare
  v_camp  uuid;
  v_stuck uuid;
  fay     uuid;
  gus     uuid;
  hal     uuid;
  s_hal   uuid;
  s_fay   uuid;
  s_gus   uuid;
  r       record;
begin
  insert into email_campaigns (name, subject, body, audience) values ('assert-cc in flight', 'S', 'B', 'subscribed') returning id into v_camp;
  insert into email_campaigns (name, subject, body, audience) values ('assert-cc stuck', 'S', 'B', 'subscribed') returning id into v_stuck;
  update email_campaigns set locked_at = now() - interval '50 days' where id in (v_camp, v_stuck);
  insert into customers (email, first_name, marketing_email, marketing_email_source, marketing_email_updated_at) values
    ('fay@assertcc.test', 'Fay', 'subscribed', 'account', now() - interval '200 days') returning id into fay;
  insert into customers (email, first_name, marketing_email, marketing_email_source, marketing_email_updated_at) values
    ('gus@assertcc.test', 'Gus', 'subscribed', 'account', now() - interval '200 days') returning id into gus;
  insert into customers (email, first_name, marketing_email, marketing_email_source, marketing_email_updated_at) values
    ('hal@assertcc.test', 'Hal', 'subscribed', 'account', now() - interval '200 days') returning id into hal;

  -- Hal was sent it 40 days ago: on his email alone it has closed.
  select send_id into s_hal from claim_marketing_campaign_send(hal, v_camp, 'w1');
  perform finish_campaign_send(s_hal, true, 're_cc_hal');
  update customer_campaign_sends set sent_at = now() - interval '40 days' where id = s_hal;

  -- Fay is claimed, and her email is still going out when it is completed.
  select send_id into s_fay from claim_marketing_campaign_send(fay, v_camp, 'w2');
  update email_campaigns set completed_at = now() where id = v_camp;
  select * into r from email_campaign_stats where campaign_id = v_camp;
  assert r.results_final_at = (select sent_at from customer_campaign_sends where id = s_fay) + interval '30 days',
    format('an email going out keeps it open 30 days: %s', r.results_final_at);
  assert freeze_email_campaign_results(v_camp) = 0, 'not frozen while an email is going out';

  perform finish_campaign_send(s_fay, true, 're_cc_fay');
  select * into r from email_campaign_stats where campaign_id = v_camp;
  assert r.results_final_at = (select sent_at from customer_campaign_sends where id = s_fay) + interval '30 days',
    'once sent, 30 days from when it went';
  assert freeze_email_campaign_results(v_camp) = 0, 'Fay''s 30 days have only begun';

  -- Gus's sender died mid-send 40 days ago: his row stays pending for good.
  select send_id into s_gus from claim_marketing_campaign_send(gus, v_stuck, 'w1');
  update customer_campaign_sends set sent_at = now() - interval '40 days' where id = s_gus;
  update email_campaigns set completed_at = now() where id = v_stuck;
  assert freeze_email_campaign_results(v_stuck) = 1, 'a send stuck pending past its 30 days does not hold the close';
  assert (select (stats->>'pending')::int from email_campaign_final_results where campaign_id = v_stuck) = 1,
    'it is recorded as pending, not sent';
end $$;

-- ── When the results close, and the final results ────────────────────────
do $$
declare
  v_camp  uuid;
  v_quiet uuid;
  v_other uuid;
  dan     uuid;
  eve     uuid;
  s_dan   uuid;
  v_sent  timestamptz := now() - interval '10 days';
  r       record;
  f       email_campaign_final_results%rowtype;
begin
  insert into email_campaigns (name, subject, body, audience) values ('assert-cc results', 'S', 'B', 'subscribed') returning id into v_camp;
  insert into email_campaigns (name, subject, body, audience) values ('assert-cc quiet', 'S', 'B', 'subscribed') returning id into v_quiet;
  insert into email_campaigns (name, subject, body, audience) values ('assert-cc other', 'S', 'B', 'subscribed') returning id into v_other;
  update email_campaigns set locked_at = now() - interval '20 days' where id in (v_camp, v_quiet, v_other);
  insert into customers (email, first_name, marketing_email, marketing_email_source, marketing_email_updated_at) values
    ('dan@assertcc.test', 'Dan', 'subscribed', 'account', now() - interval '200 days') returning id into dan;
  insert into customers (email, first_name, marketing_email, marketing_email_source, marketing_email_updated_at) values
    ('eve@assertcc.test', 'Eve', 'subscribed', 'account', now() - interval '200 days') returning id into eve;

  select send_id into s_dan from claim_marketing_campaign_send(dan, v_camp, 'w1');
  perform finish_campaign_send(s_dan, true, 're_cc_dan');
  update customer_campaign_sends set sent_at = v_sent where id = s_dan;
  -- Dan bought 5 days after it: S$200.
  insert into orders (id, order_number, customer_id, email, status, currency, subtotal, total, shipping_address, paid_at)
  values ('cc000000-1000-4000-8000-000000000001', 'CC-1', dan, 'dan@assertcc.test', 'delivered', 'SGD', 200, 200, '{}', v_sent + interval '5 days');
  insert into order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind)
  values ('cc000000-1000-4000-8000-000000000001', 'P', 'Pillow', 1, 200, 200, 'goods');

  select * into r from email_campaign_stats where campaign_id = v_camp;
  assert r.completed_at is null and r.results_final_at is null, 'not completed: no close';

  update email_campaigns set completed_at = now() where id in (v_camp, v_quiet);
  select * into r from email_campaign_stats where campaign_id = v_camp;
  assert r.results_final_at = v_sent + interval '30 days', format('closes 30 days after the last email: %s', r.results_final_at);
  select * into r from email_campaign_stats where campaign_id = v_quiet;
  assert r.results_final_at = r.completed_at, 'nothing sent: it closes when completed';

  -- Still measuring: nothing frozen.
  assert freeze_email_campaign_results(v_camp) = 0, 'not before the close';
  assert not exists (select 1 from email_campaign_final_results where campaign_id = v_camp), 'nothing written';
  assert freeze_email_campaign_results(v_quiet) = 1, 'a campaign that closed at completion is frozen at once';

  -- Forty days on: its email was sent 50 days ago and it was completed 40 days ago.
  set local session_replication_role = replica;
  update customer_campaign_sends set sent_at = now() - interval '50 days' where id = s_dan;
  update orders set paid_at = now() - interval '45 days' where id = 'cc000000-1000-4000-8000-000000000001';
  update email_campaigns set completed_at = now() - interval '40 days' where id = v_camp;
  set local session_replication_role = origin;

  select * into r from email_campaign_stats where campaign_id = v_camp;
  assert r.results_final_at = now() - interval '20 days' and r.counting = 0, 'closed 20 days ago';

  -- One campaign by id leaves the others alone.
  update email_campaigns set completed_at = now() where id = v_other;
  assert freeze_email_campaign_results(v_camp) = 1, 'written once it has closed';
  assert freeze_email_campaign_results(v_camp) = 0, 'and only once';
  assert not exists (select 1 from email_campaign_final_results where campaign_id = v_other), 'one by id leaves the others';
  assert freeze_email_campaign_results() >= 1, 'every closed campaign';
  assert exists (select 1 from email_campaign_final_results where campaign_id = v_other), 'the other one, completed with nothing sent';
  assert not exists (
    select 1 from email_campaign_final_results fr join email_campaigns e on e.id = fr.campaign_id where e.name = 'assert-cc claims'
  ), 'never one still measuring: its email went out today';

  select * into f from email_campaign_final_results where campaign_id = v_camp;
  assert f.final_at = now() - interval '20 days' and f.counted_at between now() and clock_timestamp(), 'it keeps the close and when it was counted';
  assert (f.stats ->> 'handed')::int = 1 and (f.stats ->> 'bought')::int = 1 and (f.stats ->> 'bought_total')::numeric = 200,
    format('the numbers at the close: %s', f.stats);
  assert (f.stats ->> 'campaign_id')::uuid = v_camp and f.stats ? 'results_final_at', 'the whole stats row';
  assert jsonb_array_length(f.stage_results) = 1 and f.stage_results -> 0 ->> 'cohort' = 'sent'
     and (f.stage_results -> 0 ->> 'people')::int = 1,
    format('the stage rows at the close: %s', f.stage_results);

  -- A refund and a click after the close move the live numbers, not the final ones.
  update orders set amount_refunded = 200, status = 'refunded' where id = 'cc000000-1000-4000-8000-000000000001';
  update customer_campaign_sends set first_clicked_at = now(), clicks = 1 where id = s_dan;
  select * into r from email_campaign_stats where campaign_id = v_camp;
  assert r.bought = 0 and r.clicked = 1, 'the live view moved';
  select * into f from email_campaign_final_results where campaign_id = v_camp;
  assert (f.stats ->> 'bought')::int = 1 and (f.stats ->> 'clicked')::int = 0, 'the final results did not';

  begin
    update email_campaign_final_results set stats = '{}'::jsonb where campaign_id = v_camp;
    assert false, 'final results are never changed';
  exception when check_violation then null;
  end;
  begin
    insert into email_campaign_final_results (campaign_id, final_at, counted_at, stats)
    values (v_other, now(), now() - interval '1 day', '{}'::jsonb);
    assert false, 'counted before its close';
  exception when check_violation or unique_violation then null;
  end;
end $$;

rollback;

select 'campaign completion ok';
