-- A bounced campaign email turns marketing email off (20261206120000;
-- owner, 2026-12-06), asserted against real Postgres.
--
-- Run by scripts/check-bounce-unsubscribes-sql.sh, which loads
-- bounce-backfill-fixture.sql before that migration so its backfill has
-- bounces to read. It prints one line, `bounce unsubscribes ok`.
--
-- The live-path checks run in one transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

-- ── The backfill ───────────────────────────────────────────────────────────
do $$
declare
  r record;
begin
  select c.marketing_email, c.marketing_email_source, c.marketing_email_updated_at into r
    from customers c where c.email = 'dead@bounce-backfill.test';
  assert r.marketing_email = 'unsubscribed' and r.marketing_email_source = 'bounce',
    format('a subscribed Customer whose email bounced is unsubscribed by the bounce: %s, %s', r.marketing_email, r.marketing_email_source);
  assert r.marketing_email_updated_at = '2026-12-03T02:01:00Z', format('dated by the bounce: %s', r.marketing_email_updated_at);
  assert (select e.campaign_send_id = s.id and e.from_state = 'subscribed'
            from customer_consent_events e
            join customers c on c.id = e.customer_id
            join customer_campaign_sends s on s.provider_message_id = 're_bf_dead'
           where c.email = 'dead@bounce-backfill.test' and e.source = 'bounce'),
    'the event names the send that bounced';

  select c.marketing_email_updated_at,
         (select count(*) from customer_consent_events e where e.customer_id = c.id and e.source = 'bounce') as events,
         (select s.provider_message_id from customer_consent_events e
            join customer_campaign_sends s on s.id = e.campaign_send_id
           where e.customer_id = c.id and e.source = 'bounce') as send
    into r
    from customers c where c.email = 'twice@bounce-backfill.test';
  assert r.events = 1, format('two bounces, one unsubscribe: %s', r.events);
  assert r.marketing_email_updated_at = '2026-12-06T04:49:00Z' and r.send = 're_bf_twice2', 'dated by, and naming, the latest bounce';

  assert (select marketing_email = 'unsubscribed' and marketing_email_source = 'bounce'
            from customers where email = 'notice@bounce-backfill.test'),
    'never asked, and bounced: unsubscribed, so no box subscribes the dead address';

  assert (select marketing_email = 'unsubscribed' and marketing_email_source = 'unsubscribe_link'
            from customers where email = 'left@bounce-backfill.test'),
    'their own unsubscribe stays theirs';
  assert (select marketing_email = 'subscribed' and marketing_email_source = 'account'
            from customers where email = 'back@bounce-backfill.test'),
    'subscribed again since the bounce: that stays';
  assert (select marketing_email = 'subscribed' from customers where email = 'fine@bounce-backfill.test'),
    'a delivered email changes nothing';

  assert (select marketing_email_source = 'bounce' from admin_customer_overview where email = 'dead@bounce-backfill.test'),
    'the Customer overview says what set it';

  -- Lost only when nothing else reaches them (owner, 2026-12-06).
  assert (select lifecycle_stage from admin_customer_overview where email = 'dead@bounce-backfill.test') = 'lost',
    'bounced, no mobile: Lost';
  select o.marketing_email, o.marketing_email_source, o.lifecycle_stage into r
    from admin_customer_overview o where o.email = 'mobile@bounce-backfill.test';
  assert r.marketing_email = 'unsubscribed' and r.marketing_email_source = 'bounce', 'a mobile does not keep marketing email on';
  assert r.lifecycle_stage = 'lead', format('bounced with a valid mobile: the stage their purchases give, not Lost: %s', r.lifecycle_stage);
end $$;

-- ── A bounce from the webhook ──────────────────────────────────────────────
do $$
declare
  v_camp uuid;
  ann    uuid;
  bea    uuid;
  cid    uuid;
  s_ann  uuid;
  s_bea  uuid;
  s_cid  uuid;
  r      record;
  ok     boolean;
begin
  insert into email_campaigns (name, subject, body, audience) values ('assert-bounce', 'S', 'B', 'subscribed') returning id into v_camp;
  insert into customers (email, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('ann@assert-bounce.test', 'subscribed', 'checkout', now() - interval '90 days') returning id into ann;
  insert into customers (email, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('bea@assert-bounce.test', 'subscribed', 'checkout', now() - interval '90 days') returning id into bea;
  insert into customers (email, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('cid@assert-bounce.test', 'subscribed', 'checkout', now() - interval '90 days') returning id into cid;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at)
  values (ann, 'campaign:' || v_camp, v_camp, 'w1', 'sent', 're_ab_ann', now() - interval '1 hour') returning id into s_ann;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at)
  values (bea, 'campaign:' || v_camp, v_camp, 'w1', 'sent', 're_ab_bea', now() - interval '1 hour') returning id into s_bea;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at)
  values (cid, 'campaign:' || v_camp, v_camp, 'w1', 'sent', 're_ab_cid', now() - interval '1 hour') returning id into s_cid;

  select * into r from record_campaign_send_event('re_ab_ann', 'bounced', now() - interval '59 minutes');
  assert r.changed and r.unsubscribed, 'a bounce marks the send and unsubscribes';
  assert (select status = 'bounced' from customer_campaign_sends where id = s_ann), 'the send is bounced';
  assert (select marketing_email = 'unsubscribed' and marketing_email_source = 'bounce'
            and marketing_email_updated_at = now() - interval '59 minutes'
            from customers where id = ann),
    'unsubscribed by the bounce, when it bounced';
  assert (select campaign_send_id from customer_consent_events where customer_id = ann and source = 'bounce') = s_ann,
    'the event names the send';
  assert (select lifecycle_stage from admin_customer_overview where id = ann) = 'lost', 'bounced, no mobile: Lost';
  update customers set phone = '+65 9123 4567' where id = ann;
  assert (select lifecycle_stage from admin_customer_overview where id = ann) = 'lead', 'a valid mobile added: no longer Lost';
  update customers set phone = '12' where id = ann;
  assert (select lifecycle_stage from admin_customer_overview where id = ann) = 'lost', 'a number that is not valid reaches nobody: Lost';
  update customers set phone = null where id = ann;

  -- Resend retries a webhook: the same bounce again changes nothing.
  select * into r from record_campaign_send_event('re_ab_ann', 'bounced');
  assert not r.changed and not r.unsubscribed, 'a replayed bounce changes nothing';

  -- A ticked box on the dead address does not subscribe it again.
  ok := set_marketing_email(ann, 'subscribed', 'checkout');
  assert not ok and (select marketing_email = 'unsubscribed' from customers where id = ann), 'a box never subscribes a bounced address';
  -- They can, from their account; a late replay of the old bounce leaves that.
  assert set_marketing_email(ann, 'subscribed', 'account'), 'the customer subscribes again';
  select * into r from record_campaign_send_event('re_ab_ann', 'bounced');
  assert not r.unsubscribed and (select marketing_email = 'subscribed' from customers where id = ann),
    'an old bounce replayed after a re-subscribe leaves it';

  -- Unsubscribed by their own hand first: that stays the reason.
  perform set_marketing_email(bea, 'unsubscribed', 'unsubscribe_link', null, s_bea);
  select * into r from record_campaign_send_event('re_ab_bea', 'bounced');
  assert r.changed and not r.unsubscribed, 'already unsubscribed: the send bounces, consent is left';
  assert (select marketing_email_source = 'unsubscribe_link' from customers where id = bea), 'their own unsubscribe stays theirs';
  update customers set phone = '+6591234567' where id = bea;
  assert (select lifecycle_stage from admin_customer_overview where id = bea) = 'lost',
    'someone who unsubscribed themselves is Lost, mobile or not';

  -- A bounce only ever unsubscribes.
  begin
    perform set_marketing_email(cid, 'subscribed', 'bounce');
    assert false, 'a bounce never subscribes';
  exception when invalid_parameter_value then null;
  end;

  -- Not someone choosing to leave: not the campaign's Unsubscribed, never asked why.
  select * into r from record_campaign_send_event('re_ab_cid', 'bounced');
  assert r.unsubscribed, 'cid bounced';
  assert (select unsubscribed from email_campaign_stats where campaign_id = v_camp) = 1,
    format('the campaign counts only bea''s unsubscribe link: %s', (select unsubscribed from email_campaign_stats where campaign_id = v_camp));
  assert record_unsubscribe_reason(cid, 'other', 'x') = 'not_asked', 'nobody is asked why an address bounced';

  -- A spam complaint still unsubscribes as it did.
  select * into r from record_campaign_send_event('re_ab_cid', 'complained');
  assert r.changed and not r.unsubscribed, 'already unsubscribed by the bounce';
  assert (select status = 'complained' from customer_campaign_sends where id = s_cid), 'the complaint is recorded on the send';
end $$;

rollback;

select 'bounce unsubscribes ok';
