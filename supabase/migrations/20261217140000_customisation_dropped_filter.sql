-- Customisation: Dropped, a Customers-list filter (PRD results-vs-orders,
-- slice 06; ADR 0067; owner decisions 2026-12-17).
--
-- 1. result_drop_reason(): why a Result is a Dropped Result, or null. It is
--    the rule Results' *Dropped* tab reads (rowDropReason in
--    lib/results/drop-reason.ts: resultStage, bucketFor, dropReason), written
--    out for the columns it depends on. A Result linked to an Order is never
--    dropped; nor is one held with a card hold, assigned, accepted, captured
--    or awaiting payment. lib/results/drop-reason.check.ts runs both on every
--    combination of those columns and fails on any row where they differ.
--
-- 2. admin_customer_overview appends when the Customer's latest open drop
--    was, overall and per reason. A drop is open when the Result is not
--    archived (Archive files it off the *Dropped* tab) and no paid Order of
--    theirs came after it: paid_at later than the Result's created_at, the
--    same counted Orders as `paid_orders`. A drop is dated by when its
--    Result was started, which no later save, Staff edit, archive or link
--    moves (the updated_at trigger would). A Result is theirs by
--    `customer_id`, or, with none, by its email equal to theirs (ignoring
--    case), as customerIdForResult (lib/crm/customer-link.ts) reads it: a
--    customisation's email finds or makes its Customer (ADR 0051 a) but the
--    Draft save does not write `customer_id`, so most Drafts carry only the
--    email. A Result with no email and no Customer has no one to list. CUSTOMER_OVERVIEW_COLUMNS (lib/crm/customer-overview.ts)
--    lists the same columns. Every other column is as 20261207100000 left it.
--
-- No Marketing consent is read or written here: the filter lists people, and
-- every send narrows them by consent and suppression as for any Audience.
--
-- DEPLOY ORDER: apply before the code. The Customers list selects these
-- columns, so the code fails on a database without them
-- (lib/crm/dropped-columns.check.ts, `pnpm checks --live`). Idempotent.

-- ---------------------------------------------------------------------
-- 1. The drop rule
-- ---------------------------------------------------------------------
create or replace function public.result_drop_reason(
  p_status text,
  p_source text,
  p_payment_intent_id text,
  p_order_id uuid,
  p_authorized_amount numeric,
  p_assigned_at timestamptz
) returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_order_id is not null then null
    when p_status = 'held' and p_payment_intent_id is null and p_assigned_at is not null then 'did_not_pay'
    when p_status = 'held' and p_payment_intent_id is null and p_authorized_amount is not null then 'card_step'
    when p_status = 'held' and p_payment_intent_id is null
         and coalesce(p_source, '') in ('online_purchase', 'staff_assisted') then null
    when p_status = 'held' and p_payment_intent_id is null then 'saved_not_bought'
    when p_status in ('held', 'assigned', 'accepted', 'captured', 'awaiting_payment') then null
    when p_status = 'declined' then 'declined'
    when p_status = 'expired' then 'hold_expired'
    when p_status = 'cancelled' then 'cancelled'
    else 'stopped'
  end
$$;

comment on function public.result_drop_reason(text, text, text, uuid, numeric, timestamptz) is
  'Why a Result is a Dropped Result (stopped, card_step, saved_not_bought, declined, hold_expired, cancelled, did_not_pay), or null. Mirrors rowDropReason in lib/results/drop-reason.ts.';

revoke execute on function public.result_drop_reason(text, text, text, uuid, numeric, timestamptz) from public, anon, authenticated;
grant execute on function public.result_drop_reason(text, text, text, uuid, numeric, timestamptz) to service_role;

create index if not exists idx_mp_config_responses_unlinked_email
  on public.mp_config_responses (lower(btrim(customer_email)))
  where customer_id is null;

-- ---------------------------------------------------------------------
-- 2. The Customer overview, with their open drops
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
  -- 20261207100000: what set their Marketing consent, so a bounce can be told
  -- from an unsubscribe.
  c.marketing_email_source,
  -- 20261217140000: their latest open Dropped Result, and per reason.
  dr.last_dropped_at,
  dr.dropped_stopped_at,
  dr.dropped_card_step_at,
  dr.dropped_saved_not_bought_at,
  dr.dropped_declined_at,
  dr.dropped_hold_expired_at,
  dr.dropped_cancelled_at,
  dr.dropped_did_not_pay_at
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
-- 20261207100000: when they left marketing, for the stage and the sunset
-- rule. An unsubscribe by a bounced email counts only while no valid mobile
-- can reach them (owner, 2026-12-06): a bounced Customer with a mobile keeps
-- the stage their purchases and bookings give.
left join lateral (
  select case when c.marketing_email = 'unsubscribed'
               and not (c.marketing_email_source is not distinct from 'bounce'
                        and public.is_valid_phone(c.phone))
              then c.marketing_email_updated_at
         end as unsubscribed_at
) un on true
-- 20261217140000: Dropped Results that are theirs, not archived, with no
-- paid Order after.
left join lateral (
  select max(d.at)                                                  as last_dropped_at,
         max(d.at) filter (where d.reason = 'stopped')              as dropped_stopped_at,
         max(d.at) filter (where d.reason = 'card_step')            as dropped_card_step_at,
         max(d.at) filter (where d.reason = 'saved_not_bought')     as dropped_saved_not_bought_at,
         max(d.at) filter (where d.reason = 'declined')             as dropped_declined_at,
         max(d.at) filter (where d.reason = 'hold_expired')         as dropped_hold_expired_at,
         max(d.at) filter (where d.reason = 'cancelled')            as dropped_cancelled_at,
         max(d.at) filter (where d.reason = 'did_not_pay')          as dropped_did_not_pay_at
    from (
      select r.created_at as at,
             public.result_drop_reason(r.status, r.source, r.payment_intent_id, r.order_id,
                                       r.authorized_amount, r.assigned_at) as reason
        from public.mp_config_responses r
       where r.customer_id = c.id
         and r.archived_at is null
      union all
      select r.created_at,
             public.result_drop_reason(r.status, r.source, r.payment_intent_id, r.order_id,
                                       r.authorized_amount, r.assigned_at)
        from public.mp_config_responses r
       where r.customer_id is null
         and lower(btrim(r.customer_email)) = lower(c.email)
         and r.archived_at is null
    ) d
   where d.reason is not null
     and d.at > coalesce(po.last_paid_at, '-infinity'::timestamptz)
) dr on true;

revoke all on public.admin_customer_overview from anon, authenticated;
grant select on public.admin_customer_overview to service_role;
