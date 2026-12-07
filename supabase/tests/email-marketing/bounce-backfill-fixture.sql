-- Bounces recorded before 20261207100000_bounce_unsubscribes.sql, for its
-- backfill. scripts/check-bounce-unsubscribes-sql.sh loads this after every
-- earlier migration and before that one; assert-bounce-unsubscribes.sql then
-- reads what the backfill did, by email.

do $$
declare
  v_camp uuid;
  c      uuid;
begin
  insert into email_campaigns (name, subject, body, audience)
  values ('bounce-backfill', 'S', 'B', 'subscribed') returning id into v_camp;

  -- Subscribed by the import; their campaign email bounced on 3 Dec.
  insert into customers (email, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('dead@bounce-backfill.test', 'subscribed', 'import_default', '2026-10-21T00:00:00Z') returning id into c;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at, bounced_at)
  values (c, 'campaign:' || v_camp, v_camp, 'w2', 'bounced', 're_bf_dead', '2026-12-03T02:00:00Z', '2026-12-03T02:01:00Z');

  -- Bounced, but a valid mobile is on file: unsubscribed, not Lost.
  insert into customers (email, phone, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('mobile@bounce-backfill.test', '+6591234567', 'subscribed', 'import_default', '2026-10-21T00:00:00Z') returning id into c;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at, bounced_at)
  values (c, 'campaign:' || v_camp, v_camp, 'w2', 'bounced', 're_bf_mobile', '2026-12-03T02:00:00Z', '2026-12-03T02:01:00Z');

  -- Two bounces: the later one dates it.
  insert into customers (email, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('twice@bounce-backfill.test', 'subscribed', 'import_default', '2026-10-21T00:00:00Z') returning id into c;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at, bounced_at)
  values (c, 'migration_announcement', null, 'w1', 'bounced', 're_bf_twice1', '2026-10-25T02:00:00Z', '2026-10-25T02:01:00Z'),
         (c, 'campaign:' || v_camp, v_camp, 'w3', 'bounced', 're_bf_twice2', '2026-12-06T04:48:00Z', '2026-12-06T04:49:00Z');

  -- Never asked; the service notice to them bounced.
  insert into customers (email, marketing_email)
  values ('notice@bounce-backfill.test', 'not_subscribed') returning id into c;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at, bounced_at)
  values (c, 'migration_service_notice', null, 'w1', 'bounced', 're_bf_notice', '2026-10-26T02:00:00Z', '2026-10-26T02:01:00Z');

  -- Unsubscribed themselves before it bounced: their own unsubscribe stays.
  insert into customers (email, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('left@bounce-backfill.test', 'unsubscribed', 'unsubscribe_link', '2026-11-01T00:00:00Z') returning id into c;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at, bounced_at)
  values (c, 'campaign:' || v_camp, v_camp, 'w2', 'bounced', 're_bf_left', '2026-12-03T02:00:00Z', '2026-12-03T02:01:00Z');

  -- Bounced in October, then subscribed again from their account: that stays.
  insert into customers (email, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('back@bounce-backfill.test', 'subscribed', 'account', '2026-11-10T00:00:00Z') returning id into c;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at, bounced_at)
  values (c, 'migration_announcement', null, 'w1', 'bounced', 're_bf_back', '2026-10-25T02:00:00Z', '2026-10-25T02:01:00Z');

  -- Delivered: nothing changes.
  insert into customers (email, marketing_email, marketing_email_source, marketing_email_updated_at)
  values ('fine@bounce-backfill.test', 'subscribed', 'import_default', '2026-10-21T00:00:00Z') returning id into c;
  insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, provider_message_id, sent_at)
  values (c, 'campaign:' || v_camp, v_camp, 'w2', 'sent', 're_bf_fine', '2026-12-03T02:00:00Z');
end $$;
