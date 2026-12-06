-- A bounced campaign email turns marketing email off (owner, 2026-12-06:
-- "auto flag out bounced emails in our customer list and turn the emails
-- marketing off automatically", after 8 of 100 bounced on 3 Dec and 7 of 100
-- on 6 Dec).
--
-- Until now a hard bounce only marked the send `bounced`: the claim rule and
-- the draft reminders already skipped that Customer, but their Marketing
-- consent still read *Subscribed* and nothing on the Customers list said the
-- address was dead. A spam complaint has unsubscribed since 20261020130000;
-- a bounce now does the same, under its own Consent source.
--
-- 1. Consent source `bounce`: an email to the address bounced. It only ever
--    unsubscribes, like `complaint` and `support`. As with any unsubscribe,
--    no box, import or sign-up subscribes them again; only the customer, from
--    their account (`account`), does. set_marketing_email() is restated from
--    20261117100000 with the source added to its list.
--
-- 2. record_campaign_send_event(): a bounce that moves a send from `sent` to
--    `bounced` also unsubscribes its Customer with source `bounce`, naming the
--    send. A replayed bounce for a send already `bounced` changes nothing, so
--    it cannot undo a re-subscribe made since. Someone already unsubscribed
--    keeps the source they had (their own unsubscribe stays theirs).
--    Restated from 20261031152709; the complaint branch is unchanged.
--
-- 3. Backfill: every Customer with a bounced campaign send who is not
--    unsubscribed, dated by their latest bounce and naming that send, unless
--    their consent changed after it (a re-subscribe since stays).
--
-- 4. admin_customer_overview appends `marketing_email_source`, so the
--    Customers list can flag *Email bounced* and filter by it. CUSTOMER_
--    OVERVIEW_COLUMNS (lib/crm/customer-overview.ts) lists the same columns.
--    The Lifecycle stage reads an unsubscribe from `un`: a bounce makes a
--    Customer *Lost* only when there is no valid mobile on file to reach
--    them either (owner, 2026-12-06: "If the email bounced and if there is
--    no mobile or any other way to contact our users, then they are counted
--    as lost"). Every other unsubscribe counts as before. The stage, its
--    sub-status, `lifecycle_statuses` and Unengaged all read `un`, so the
--    Stage filter, the lifecycle chart and the campaign blocker agree. Every
--    other column is as 20261108100000 left it.
--
-- A bounce is not someone choosing to leave: the campaign's *Unsubscribed*
-- count (email_campaign_stats, email_campaign_results) reads only
-- `unsubscribe_link`, and record_unsubscribe_reason() answers `not_asked` for
-- it, as before.
--
-- Idempotent.

-- ---------------------------------------------------------------------
-- 1. The consent source
-- ---------------------------------------------------------------------
alter table public.customers drop constraint if exists customers_marketing_email_source_check;
alter table public.customers add constraint customers_marketing_email_source_check check (
  marketing_email_source in (
    'shopify_import', 'import_default', 'shopify_unsubscribed', 'checkout',
    'customisation', 'appointment', 'sign_in', 'newsletter', 'explore_claim',
    'account', 'unsubscribe_link', 'complaint', 'support', 'bounce'
  )
);

alter table public.customer_consent_events drop constraint if exists customer_consent_events_source_check;
alter table public.customer_consent_events add constraint customer_consent_events_source_check check (
  source in (
    'shopify_import', 'import_default', 'shopify_unsubscribed', 'checkout',
    'customisation', 'appointment', 'sign_in', 'newsletter', 'explore_claim',
    'account', 'unsubscribe_link', 'complaint', 'support', 'bounce'
  )
);

create or replace function public.set_marketing_email(
  p_customer_id      uuid,
  p_to               text,
  p_source           text,
  p_at               timestamptz default null,
  p_campaign_send_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current        text;
  v_current_source text;
  v_at             timestamptz := coalesce(p_at, now());
  v_send           uuid;
begin
  if p_to is null or p_to not in ('subscribed', 'unsubscribed') then
    raise exception 'A consent change subscribes or unsubscribes, not %', coalesce(p_to, 'null')
      using errcode = 'invalid_parameter_value';
  end if;
  if p_source is null or p_source not in (
    'shopify_import', 'import_default', 'shopify_unsubscribed', 'checkout',
    'customisation', 'appointment', 'sign_in', 'newsletter', 'explore_claim',
    'account', 'unsubscribe_link', 'complaint', 'support', 'bounce'
  ) then
    raise exception 'Unknown consent source %', coalesce(p_source, 'null')
      using errcode = 'invalid_parameter_value';
  end if;
  if p_to = 'subscribed' and p_source not in (
    'account', 'shopify_import', 'import_default', 'checkout', 'customisation', 'appointment',
    'sign_in', 'newsletter', 'explore_claim'
  ) then
    raise exception 'Only the customer, the import or a box they left ticked subscribes them (not %)', p_source
      using errcode = 'invalid_parameter_value';
  end if;
  if p_to = 'unsubscribed' and p_source in (
    'shopify_import', 'import_default', 'checkout', 'customisation', 'appointment',
    'sign_in', 'newsletter', 'explore_claim'
  ) then
    raise exception 'The source % never unsubscribes anyone', p_source
      using errcode = 'invalid_parameter_value';
  end if;

  -- Lock the row so two changes at once cannot both see the old state.
  select marketing_email, marketing_email_source
    into v_current, v_current_source
    from customers where id = p_customer_id for update;
  if not found then
    raise exception 'Customer % not found', p_customer_id using errcode = 'no_data_found';
  end if;

  if v_current = p_to then
    return false;
  end if;
  -- The import, its default, the boxes, the sign-up and the Explore claim
  -- subscribe only someone nobody has asked. The trigger would refuse an
  -- unsubscribed one; this skips it quietly, so one row does not fail an
  -- import chunk, a sale, a booking, a sign-in or a claim.
  if p_source in ('shopify_import', 'import_default', 'checkout', 'customisation', 'appointment',
                  'sign_in', 'newsletter', 'explore_claim')
     and v_current <> 'not_subscribed' then
    return false;
  end if;
  -- Shopify's list is older than a choice the customer made here.
  if p_source = 'shopify_unsubscribed' and v_current_source = 'account' then
    return false;
  end if;

  -- The campaign send behind it, only when it is this Customer's own.
  if p_campaign_send_id is not null then
    select s.id into v_send
      from customer_campaign_sends s
     where s.id = p_campaign_send_id and s.customer_id = p_customer_id;
  end if;

  update customers
     set marketing_email = p_to,
         marketing_email_source = p_source,
         marketing_email_updated_at = v_at
   where id = p_customer_id;

  insert into customer_consent_events (customer_id, channel, from_state, to_state, source, created_at, campaign_send_id)
  values (p_customer_id, 'email', v_current, p_to, p_source, v_at, v_send);

  return true;
end;
$$;

revoke execute on function public.set_marketing_email(uuid, text, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.set_marketing_email(uuid, text, text, timestamptz, uuid) to service_role;

-- ---------------------------------------------------------------------
-- 2. A bounce unsubscribes
-- ---------------------------------------------------------------------
create or replace function public.record_campaign_send_event(
  p_provider_message_id text,
  p_event               text,
  p_at                  timestamptz default null
)
returns table (send_id uuid, customer_id uuid, changed boolean, unsubscribed boolean)
language plpgsql
volatile
security invoker
set search_path = public
as $$
declare
  v_row     customer_campaign_sends%rowtype;
  v_at      timestamptz := coalesce(p_at, now());
  v_changed boolean := false;
  v_unsub   boolean := false;
begin
  if p_event is null or p_event not in ('bounced', 'complained') then
    raise exception 'A send event is bounced or complained, not %', coalesce(p_event, 'null')
      using errcode = 'invalid_parameter_value';
  end if;

  select * into v_row
    from customer_campaign_sends s
   where s.provider_message_id = nullif(btrim(p_provider_message_id), '')
   for update;
  if not found then
    return;
  end if;

  if p_event = 'bounced' then
    if v_row.status = 'sent' then
      update customer_campaign_sends
         set status = 'bounced', bounced_at = coalesce(bounced_at, v_at)
       where id = v_row.id;
      v_changed := true;
      v_unsub := set_marketing_email(v_row.customer_id, 'unsubscribed', 'bounce', v_at, v_row.id);
    end if;
  else
    if v_row.status in ('sent', 'bounced') then
      update customer_campaign_sends
         set status = 'complained', complained_at = coalesce(complained_at, v_at)
       where id = v_row.id;
      v_changed := true;
    end if;
    v_unsub := set_marketing_email(v_row.customer_id, 'unsubscribed', 'complaint', v_at, v_row.id);
  end if;

  return query select v_row.id, v_row.customer_id, v_changed, v_unsub;
end;
$$;

revoke execute on function public.record_campaign_send_event(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_campaign_send_event(text, text, timestamptz) to service_role;

-- ---------------------------------------------------------------------
-- 3. Backfill: the bounces already recorded
-- ---------------------------------------------------------------------
select public.set_marketing_email(b.customer_id, 'unsubscribed', 'bounce', b.bounced_at, b.send_id)
  from (
    select distinct on (s.customer_id) s.customer_id, s.id as send_id, s.bounced_at
      from public.customer_campaign_sends s
     where s.bounced_at is not null
     order by s.customer_id, s.bounced_at desc, s.id desc
  ) b
  join public.customers c on c.id = b.customer_id
 where c.marketing_email <> 'unsubscribed'
   and (c.marketing_email_updated_at is null or c.marketing_email_updated_at <= b.bounced_at);

-- ---------------------------------------------------------------------
-- 4. The Customer overview, with what set their consent
-- ---------------------------------------------------------------------
create or replace view public.admin_customer_overview with (security_invoker = true) as
select
  c.id,
  c.email,
  c.first_name,
  c.last_name,
  c.phone,
  c.tags,
  c.total_orders,
  c.total_spent,
  c.created_at,
  c.auth_user_id is not null as has_account,
  c.account_linked_at,
  c.account_last_seen_at,
  m.customer_id is not null  as from_shopify,
  m.created_by_import,
  m.imported_at,
  m.claimed_at,
  m.shopify_orders_count,
  m.shopify_amount_spent,
  -- CRM 11 (20261020200000): Contact status.
  c.account_providers,
  not public.is_blank_phone(c.phone) as has_phone,
  public.is_valid_phone(c.phone)     as phone_valid,
  -- Migration slice 06 (20261020200100): the Claim link.
  (select min(cl.first_clicked_at)
     from public.customer_claim_links cl
    where cl.customer_id = c.id)                               as claim_link_first_clicked_at,
  -- PRD-loyalty-points slice 06: Points, and the Claim bonus.
  coalesce(pt.points_available, 0)::int as points_available,
  pt.claim_bonus_at,
  -- CRM 06 (20261020200200): Follow-ups not done yet.
  coalesce(f.open_followups, 0)::int as open_followups,
  -- CRM slice 04 (20261020200300): what they bought, when, and whether they were re-adjusted.
  coalesce(po.paid_orders, 0)        as paid_orders,
  po.first_paid_at,
  po.last_paid_at,
  coalesce(pl.bought, '{}'::text[])  as bought,
  rb.last_readjusted_at,
  lower(c.email || ' ' || coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) as search_text,
  -- Migration 07 (20261020200400): Marketing consent.
  c.marketing_email,
  c.marketing_email_updated_at,
  -- CRM slice 12 (20261020200500): reviews.
  rq.asked_at                        as review_requested_at,
  rr.first_clicked_at                as review_link_clicked_at,
  gr.star_rating                     as google_review_rating,
  gr.reviewed_at                     as google_reviewed_at,
  coalesce(sr.shop_reviews_count, 0) as shop_reviews_count,
  sr.shop_review_avg_rating,
  coalesce(gr.star_rating::int, round(sr.shop_review_avg_rating)::int) as review_rating,
  -- Migration 08 (20261020200700): the latest campaign email the provider accepted.
  (select max(cs.sent_at)
     from public.customer_campaign_sends cs
    where cs.customer_id = c.id
      and cs.status in ('sent', 'bounced', 'complained'))      as last_campaign_sent_at,
  -- PRD-crm-retention-loop slice 03: the Lifecycle stage. Purchases here plus
  -- the Shopify-era count; attended Re-adjustment bookings; and the
  -- unsubscribe, if they are unsubscribed. The latest purchase is `lp`'s: a
  -- Shopify-era one is dated by their latest Fitting record (ADR 0042 m).
  coalesce(pu.purchases, 0) + coalesce(m.shopify_orders_count, 0) as purchases,
  lp.last_purchase_at,
  public.customer_lifecycle_stage(
    coalesce(pu.purchases, 0) + coalesce(m.shopify_orders_count, 0),
    lp.last_purchase_at,
    coalesce(rb.attended_bookings, 0), rb.last_readjusted_at,
    un.unsubscribed_at,
    now())                                                     as lifecycle_stage,
  public.customer_lifecycle_detail(
    coalesce(pu.purchases, 0) + coalesce(m.shopify_orders_count, 0),
    lp.last_purchase_at, lp.last_purchase_delivered_at,
    coalesce(rb.attended_bookings, 0), rb.last_readjusted_at,
    un.unsubscribed_at,
    now())                                                     as lifecycle_detail,
  coalesce(m.shopify_orders_count, 0) > 0
    and lp.last_purchase_at is null                            as lifecycle_undated,
  -- The funnel (owner, 2026-10-28): attended Re-adjustment bookings.
  coalesce(rb.attended_bookings, 0)                            as attended_bookings,
  -- Campaign audiences slice 04 (20261031144619): the sizes of the pillows they
  -- bought, the latest purchase's delivery, and the stage with its sub-status.
  coalesce(pl.pillow_sizes, '{}'::text[])                       as pillow_sizes,
  pu.last_purchase_delivered_at                                as last_delivered_at,
  array_remove(array[
    public.customer_lifecycle_stage(
      coalesce(pu.purchases, 0) + coalesce(m.shopify_orders_count, 0),
      lp.last_purchase_at,
      coalesce(rb.attended_bookings, 0), rb.last_readjusted_at,
      un.unsubscribed_at,
      now()),
    public.customer_lifecycle_detail(
      coalesce(pu.purchases, 0) + coalesce(m.shopify_orders_count, 0),
      lp.last_purchase_at, lp.last_purchase_delivered_at,
      coalesce(rb.attended_bookings, 0), rb.last_readjusted_at,
      un.unsubscribed_at,
      now())
  ], null)                                                     as lifecycle_statuses,
  -- Campaign audiences slice 05 (20261031152806): where they are, what they read,
  -- and what campaigns they got and clicked.
  coalesce(so.country, ad.country)                             as ship_country,
  c.locale,
  coalesce(cs.campaigns_sent, '{}'::text[])                    as campaigns_sent,
  coalesce(cs.campaigns_clicked, '{}'::text[])                 as campaigns_clicked,
  coalesce((select max(cs2.sent_at)
              from public.customer_campaign_sends cs2
             where cs2.customer_id = c.id
               and cs2.status in ('sent', 'bounced', 'complained')),
           '-infinity'::timestamptz)                           as last_emailed_at,
  -- Campaign audiences slice 12 (this file): Unengaged, the sunset rule.
  public.customer_unengaged(
    public.customer_lifecycle_stage(
      coalesce(pu.purchases, 0) + coalesce(m.shopify_orders_count, 0),
      lp.last_purchase_at,
      coalesce(rb.attended_bookings, 0), rb.last_readjusted_at,
      un.unsubscribed_at,
      now()),
    public.customer_lifecycle_detail(
      coalesce(pu.purchases, 0) + coalesce(m.shopify_orders_count, 0),
      lp.last_purchase_at, lp.last_purchase_delivered_at,
      coalesce(rb.attended_bookings, 0), rb.last_readjusted_at,
      un.unsubscribed_at,
      now()),
    c.created_at,
    coalesce(en.sent, 0),
    coalesce(en.clicked, 0),
    now())                                                     as unengaged,
  -- ADR 0042 (m): the latest purchase is a Shopify-era one, dated by their
  -- latest Fitting record, not an Order here.
  lp.dated_by_fitting                                          as last_purchase_dated_by_fitting,
  -- 20261206120000: what set their Marketing consent, so a bounce can be told
  -- from an unsubscribe.
  c.marketing_email_source
from public.customers c
left join public.migrated_customers m on m.customer_id = c.id
-- The balance is the sum of the ledger (ADR 0030 (q)); at most one
-- claim_bonus entry per Customer (points_ledger_one_claim_bonus).
left join (
  select l.customer_id,
         sum(l.points)                                          as points_available,
         min(l.created_at) filter (where l.kind = 'claim_bonus') as claim_bonus_at
    from public.points_ledger l
   group by l.customer_id
) pt on pt.customer_id = c.id
left join (
  select customer_id, count(*) as open_followups
  from public.customer_followups
  where done_at is null
  group by customer_id
) f on f.customer_id = c.id
left join (
  select o.customer_id,
         count(*)::int  as paid_orders,
         min(o.paid_at) as first_paid_at,
         max(o.paid_at) as last_paid_at
    from public.orders o
   where o.customer_id is not null
     and o.paid_at is not null
     and o.status not in ('pending', 'cancelled', 'refunded', 'payment_failed')
   group by o.customer_id
) po on po.customer_id = c.id
left join (
  select l.customer_id,
         array_remove(array[
           case when bool_or(l.product_type = 'pillow' and l.tier = 'premium') then 'premium' end,
           case when bool_or(l.product_type = 'pillow' and l.tier = 'basic')   then 'basic' end,
           case when bool_or(l.product_type = 'bolster')                       then 'mbolster' end,
           case when bool_or(l.product_type = 'accessory')                     then 'accessory' end
         ], null) as bought,
         array_remove(array[
           case when bool_or(l.product_type = 'pillow' and upper(btrim(l.size)) = 'XS') then 'XS' end,
           case when bool_or(l.product_type = 'pillow' and upper(btrim(l.size)) = 'S') then 'S' end,
           case when bool_or(l.product_type = 'pillow' and upper(btrim(l.size)) = 'M') then 'M' end,
           case when bool_or(l.product_type = 'pillow' and upper(btrim(l.size)) = 'L') then 'L' end,
           case when bool_or(l.product_type = 'pillow' and upper(btrim(l.size)) = 'XL') then 'XL' end
         ], null) as pillow_sizes
    from public.customer_purchase_lines l
   where l.customer_id is not null
   group by l.customer_id
) pl on pl.customer_id = c.id
left join (
  select b.customer_id,
         max(b.start_at) as last_readjusted_at,
         count(*)::int   as attended_bookings
    from public.readjustment_bookings b
   where b.status = 'attended'
   group by b.customer_id
) rb on rb.customer_id = c.id
-- CRM slice 12: asked on, by either channel.
left join (
  select s.customer_id, min(s.sent_at) as asked_at
    from (
      select e.customer_id, e.sent_at
        from public.customer_emails e
       where e.template = 'aftercare.review_request'
         and e.entity_id = e.customer_id
         and e.status = 'sent'
         and e.sent_at is not null
      union all
      select w.customer_id, w.sent_at
        from public.customer_whatsapp w
       where w.template = 'aftercare.review_request'
         and w.entity_id = w.customer_id
         and w.status = 'sent'
         and w.sent_at is not null
    ) s
   group by s.customer_id
) rq on rq.customer_id = c.id
-- Once per Customer: its primary key is the Customer.
left join public.customer_review_requests rr on rr.customer_id = c.id
left join (
  select distinct on (l.customer_id)
         l.customer_id,
         g.star_rating,
         coalesce(g.review_created_at, g.created_at) as reviewed_at
    from public.customer_google_reviews l
    join public.google_reviews g on g.id = l.google_review_id
   order by l.customer_id, coalesce(g.review_created_at, g.created_at) desc
) gr on gr.customer_id = c.id
left join (
  select r.customer_id,
         count(*)::int              as shop_reviews_count,
         round(avg(r.rating), 1)    as shop_review_avg_rating
    from public.product_reviews r
   where r.customer_id is not null
   group by r.customer_id
) sr on sr.customer_id = c.id
-- Slice 03: purchases, the counted Orders (as `po` above) that hold a goods
-- line, so a re-adjustment fee Order (service lines only) is never one.
left join (
  select o.customer_id,
         count(*)::int  as purchases,
         max(o.paid_at) as last_purchase_at,
         (array_agg(o.delivered_at order by o.paid_at desc, o.id desc))[1] as last_purchase_delivered_at
    from public.orders o
   where o.customer_id is not null
     and o.paid_at is not null
     and o.status not in ('pending', 'cancelled', 'refunded', 'payment_failed')
     and exists (select 1
                   from public.order_items i
                  where i.order_id = o.id
                    and i.kind = 'goods')
   group by o.customer_id
) pu on pu.customer_id = c.id
-- ADR 0042 (m): a Migrated customer's Shopify-era orders are dated by their
-- latest Fitting record, the in-store visit such an order almost always was
-- (ADR 0042 k). The latest purchase is the later of that and their latest
-- purchase here; a tie is the purchase here. A fitting-dated purchase is read
-- as in hand from the fitting, so its delivery is the fitting too: the
-- lifecycle's *New* sub-status settles 30 days after it. `last_delivered_at`
-- keeps deliveries here only. No Shopify-era order, or no fitting: as before.
left join (
  select f.customer_id, max(f.fitted_at) as last_fitted_at
    from public.customer_fittings f
   group by f.customer_id
) fi on fi.customer_id = c.id
left join lateral (
  select greatest(pu.last_purchase_at, x.fitted_at)            as last_purchase_at,
         case when x.fitted_at > coalesce(pu.last_purchase_at, '-infinity'::timestamptz)
              then x.fitted_at
              else pu.last_purchase_delivered_at
         end                                                    as last_purchase_delivered_at,
         coalesce(x.fitted_at > coalesce(pu.last_purchase_at, '-infinity'::timestamptz), false) as dated_by_fitting
    from (select case when coalesce(m.shopify_orders_count, 0) > 0 then fi.last_fitted_at end as fitted_at) x
) lp on true
-- Slice 05: the latest counted Order's country, when it names one.
left join lateral (
  select upper(btrim(o.shipping_address ->> 'country')) as country
    from public.orders o
   where o.customer_id = c.id
     and o.paid_at is not null
     and o.status not in ('pending', 'cancelled', 'refunded', 'payment_failed')
     and upper(btrim(o.shipping_address ->> 'country')) ~ '^[A-Z]{2}$'
   order by o.paid_at desc, o.id desc
   limit 1
) so on true
-- Else the default address, else the latest one saved.
left join lateral (
  select upper(btrim(a.country)) as country
    from public.customer_addresses a
   where a.customer_id = c.id
     and upper(btrim(a.country)) ~ '^[A-Z]{2}$'
   order by a.is_default desc, a.updated_at desc, a.id desc
   limit 1
) ad on true
-- The campaigns the provider accepted for them, and those they clicked.
-- A migration-wave send has no campaign and is not one.
left join (
  select s.customer_id,
         array_agg(distinct s.campaign_id::text)
           filter (where s.status in ('sent', 'bounced', 'complained')) as campaigns_sent,
         array_agg(distinct s.campaign_id::text)
           filter (where s.first_clicked_at is not null)               as campaigns_clicked
    from public.customer_campaign_sends s
   where s.campaign_id is not null
   group by s.customer_id
) cs on cs.customer_id = c.id
-- Slice 12: their latest 6 campaign emails the provider accepted, and how
-- many of those they clicked. A migration-wave send has no campaign and is
-- not one; nor is a held-out row, which sent nothing.
left join lateral (
  select count(*)::int                                          as sent,
         count(*) filter (where l.first_clicked_at is not null)::int as clicked
    from (
      select s.first_clicked_at
        from public.customer_campaign_sends s
       where s.customer_id = c.id
         and s.campaign_id is not null
         and s.status in ('sent', 'bounced', 'complained')
       order by s.sent_at desc, s.id desc
       limit 6
    ) l
) en on true
-- 20261206120000: when they left marketing, for the stage and the sunset
-- rule. An unsubscribe by a bounced email counts only while no valid mobile
-- can reach them (owner, 2026-12-06): a bounced Customer with a mobile keeps
-- the stage their purchases and bookings give.
left join lateral (
  select case when c.marketing_email = 'unsubscribed'
               and not (c.marketing_email_source is not distinct from 'bounce'
                        and public.is_valid_phone(c.phone))
              then c.marketing_email_updated_at
         end as unsubscribed_at
) un on true;

revoke all on public.admin_customer_overview from anon, authenticated;
grant select on public.admin_customer_overview to service_role;
