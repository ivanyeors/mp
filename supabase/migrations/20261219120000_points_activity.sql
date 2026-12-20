-- Points for looking after a pillow, logging sleep, visits and reviews
-- (ADR 0070; .claude/PRD-account-home/issues/02-points-and-data.md).
--
-- 1. points_ledger gains six kinds, each positive: care_done, care_month,
--    sleep_logged, visit_attended, review_checked and google_review_linked;
--    and activity_key, which each of them carries and no other kind does. A
--    unique index on (customer_id, kind, activity_key) is what makes each
--    activity pay once:
--      care_done             <task>:<due date>   sheets:2026-12-18
--      care_month            <month>             2026-12
--      sleep_logged          <night>             2026-12-17
--      visit_attended        <booking id>
--      review_checked        <product id>
--      google_review_linked  google
--    The ledger keeps the key after the Sleep log is deleted, so a deleted
--    night never pays again.
-- 2. customers.wash_day: the account's one Wash day, ISO weekday (1 Monday to
--    7 Sunday), default 5, Friday; and wash_day_set_on, the Singapore day it
--    last changed (null: never). Both written only by the Customer's Wash day
--    setting (app/[lang]/account/activity-actions.ts). A wash due before that
--    day and not ticked has moved on and can't be ticked, so changing the day
--    never opens a wash that had already moved on. Not granted to
--    authenticated: the server reads them.
-- 3. care_ticks: the Customer's Mark done on one wash date, one per Customer,
--    task and round (no two of a task within 6 days, record_care_tick), and
--    no two whole washes fewer than 300 days apart: a whole wash whose date
--    moved (a start lent back once, a person put on record or taken off it)
--    is never paid again within the year.
--    Kept when it pays nothing (Points off, a partner, an amount of 0), so
--    the calendar still shows it done. points_ledger_id is the care_done
--    entry that paid it.
-- 4. sleep_nights: the Customer's Sleep log, one row per night (the evening it
--    began). Private: read only by the Customer's own page
--    (lib/sleep/server.ts), never by a Staff page or an export.
-- 5. google_review_claims: the Customer's "I've posted it", once. It pays
--    nothing; it tells Staff to look for the review and link it.
-- 6. Eight amounts in site_settings, read by points_settings(): its return
--    type grows, so it and the three views that read it are dropped and
--    created again, each as 20261215120000_points_pillow_named.sql left it.
--      points_care_sheets 1, points_care_case 2, points_care_whole 5 (each per
--      pillow), points_care_month 5, points_sleep_night 1, points_visit 50,
--      points_review 100, points_google_review 50. 0 pays nothing.
-- 7. One function per kind, the only writer of it. Each pays nothing to a
--    partner (is_partner_customer) or while points_enabled is off, and
--    returns the points written, 0 when none:
--      record_care_tick(customer, task, due_on, pillows)          care_done
--      grant_care_month(customer, month)                          care_month
--      log_sleep_night(customer, night, bedtime, woke_at, feel)   sleep_logged
--      grant_visit_attended(booking)                              visit_attended
--      grant_review_checked(review)                               review_checked
--      grant_google_review_linked(customer)                       google_review_linked
--
-- 8. care_starts: the day washes start, set once and never changed after,
--    so a later delivery, fitting, Staff link save, re-adjustment or fitting
--    edit never moves the wash dates (owner, 2026-12-19). One row per person
--    on record (the account holder, sleeper_id null, or a Sleeper; no
--    pillow): their Pillow on record's start, never a delivery. One row per
--    delivered pillow (order_item_id, unit; no person): its delivery day,
--    so a Staff edit of the order's delivery date never moves it.
--    lib/care/server.ts lends a person's start on record, while they are on
--    record, to the earliest-delivered pillow they hold when it reads them.
--    Filled here once with the person rows for everyone with a Pillow on
--    record: the import date on an account with Shopify-era orders (the
--    one-time setup), else that person's earliest Fitting record, else the
--    Staff link's date. Every other row is added by lib/care/server.ts the
--    first time it sees one (insert, on conflict do nothing); after this,
--    only the account holder of an imported account starts on the import
--    date. The server may read and insert, never update or delete.
--
-- None moves the Milestone bonus: points_milestone_progress counts only earn
-- and clawback (ADR 0070 h). None is taken back.
--
-- Server-only: RLS on, nothing granted to anon or authenticated on the
-- tables, the column or the functions. Idempotent. Safe before the code: no
-- row is written until the code calls these functions but care_starts, which
-- no code before this reads, and the recreated views are unchanged
-- (scripts/check-points-activity-sql.sh).

-- ---------------------------------------------------------------------
-- 1. The ledger: six kinds and the activity key
-- ---------------------------------------------------------------------
alter table public.points_ledger drop constraint if exists points_ledger_kind_check;
alter table public.points_ledger
  add constraint points_ledger_kind_check check (kind in
    ('earn', 'claim_bonus', 'milestone_bonus', 'past_purchases', 'welcome_bonus', 'explore_flower',
     'pillow_named', 'care_done', 'care_month', 'sleep_logged', 'visit_attended', 'review_checked',
     'google_review_linked', 'spend', 'spend_release', 'clawback', 'adjust'));

alter table public.points_ledger drop constraint if exists points_ledger_sign;
alter table public.points_ledger
  add constraint points_ledger_sign check (
    (kind in ('earn', 'claim_bonus', 'milestone_bonus', 'past_purchases', 'welcome_bonus', 'explore_flower',
              'pillow_named', 'care_done', 'care_month', 'sleep_logged', 'visit_attended', 'review_checked',
              'google_review_linked', 'spend_release') and points > 0)
    or (kind in ('spend', 'clawback') and points < 0)
    or kind = 'adjust'
  );

alter table public.points_ledger add column if not exists activity_key text null;

alter table public.points_ledger drop constraint if exists points_ledger_activity_key;
alter table public.points_ledger
  add constraint points_ledger_activity_key check (
    (kind in ('care_done', 'care_month', 'sleep_logged', 'visit_attended', 'review_checked', 'google_review_linked'))
    = (activity_key is not null and length(activity_key) between 1 and 100)
  );

create unique index if not exists points_ledger_one_per_activity
  on public.points_ledger (customer_id, kind, activity_key)
  where activity_key is not null;

comment on column public.points_ledger.activity_key is
  'What an activity entry paid for (ADR 0070): care_done <task>:<date>, care_month <month>, sleep_logged <night>, visit_attended <booking id>, review_checked <product id>, google_review_linked google. Unique per Customer and kind.';

-- ---------------------------------------------------------------------
-- 2. The Wash day
-- ---------------------------------------------------------------------
alter table public.customers
  add column if not exists wash_day smallint not null default 5
    constraint customers_wash_day_check check (wash_day between 1 and 7);

comment on column public.customers.wash_day is
  'The account''s one Wash day, ISO weekday (1 Monday to 7 Sunday), default Friday (ADR 0070 b). Written only by the Customer''s Wash day setting.';

alter table public.customers add column if not exists wash_day_set_on date null;

comment on column public.customers.wash_day_set_on is
  'The Singapore day the Wash day last changed, null if never. A wash due before it and not ticked has moved on: record_care_tick refuses it. Written only by the Customer''s Wash day setting.';

-- ---------------------------------------------------------------------
-- 3. Ticks
-- ---------------------------------------------------------------------
create table if not exists public.care_ticks (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.customers(id) on delete cascade,
  task             text not null check (task in ('sheets', 'case', 'whole')),
  due_on           date not null,
  pillows          integer not null check (pillows > 0),
  points_ledger_id uuid null references public.points_ledger(id) on delete set null,
  created_at       timestamptz not null default now(),
  constraint care_ticks_one_per_wash unique (customer_id, task, due_on)
);

alter table public.care_ticks enable row level security;
revoke all on public.care_ticks from anon, authenticated;

comment on table public.care_ticks is
  'A Tick: the Customer''s Mark done on one wash date, covering every pillow due that day (ADR 0070). Written only by record_care_tick(). Server-only.';

-- ---------------------------------------------------------------------
-- 4. The Sleep log
-- ---------------------------------------------------------------------
create table if not exists public.sleep_nights (
  customer_id uuid not null references public.customers(id) on delete cascade,
  night       date not null,
  bedtime     time not null,
  woke_at     time not null,
  feel        text null check (feel in ('too_low', 'just_right', 'too_high')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (customer_id, night)
);

alter table public.sleep_nights enable row level security;
revoke all on public.sleep_nights from anon, authenticated;

comment on table public.sleep_nights is
  'The Sleep log: the Customer''s own nights (ADR 0070 d). Private: read only by the Customer''s own page, never by Staff. The Customer can delete it all.';

-- ---------------------------------------------------------------------
-- 5. I've posted it
-- ---------------------------------------------------------------------
create table if not exists public.google_review_claims (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  claimed_at  timestamptz not null default now()
);

alter table public.google_review_claims enable row level security;
revoke all on public.google_review_claims from anon, authenticated;

comment on table public.google_review_claims is
  'The Customer said they posted their review on Google (ADR 0070 g). Pays nothing: Staff look for it and link it. Server-only.';

-- ---------------------------------------------------------------------
-- 6. The amounts
-- ---------------------------------------------------------------------
insert into public.site_settings (key, value) values
  ('points_care_sheets', '1'),
  ('points_care_case', '2'),
  ('points_care_whole', '5'),
  ('points_care_month', '5'),
  ('points_sleep_night', '1'),
  ('points_visit', '50'),
  ('points_review', '100'),
  ('points_google_review', '50')
on conflict (key) do nothing;

drop view if exists public.admin_points_summary;
drop view if exists public.points_order_candidates;
drop view if exists public.points_past_purchase_candidates;
drop function if exists public.points_settings();

-- As 20261215120000_points_pillow_named.sql, with the eight amounts appended.
create function public.points_settings()
returns table (
  enabled            boolean,
  launch_at          timestamptz,
  earn_per_dollar    numeric,
  min_redeem         integer,
  max_share          numeric,
  claim_bonus        integer,
  claim_bonus_months integer,
  name_pillow        integer,
  care_sheets        integer,
  care_case          integer,
  care_whole         integer,
  care_month         integer,
  sleep_night        integer,
  visit              integer,
  review             integer,
  google_review      integer
)
language sql
stable
security definer
set search_path = public
as $$
  with s as (select key, btrim(value) as v from site_settings where key like 'points\_%')
  select
    coalesce((select lower(v) = 'true' from s where key = 'points_enabled'), false),
    (select case when v ~ '^\d{4}-\d{2}-\d{2}' then v::timestamptz end from s where key = 'points_launch_at'),
    coalesce((select case when v ~ '^\d+(\.\d+)?$' then v::numeric end from s where key = 'points_earn_per_dollar'), 1),
    coalesce((select case when v ~ '^\d+$' then v::integer end from s where key = 'points_min_redeem'), 500),
    coalesce((select case when v ~ '^(0(\.\d+)?|1(\.0+)?)$' then v::numeric end from s where key = 'points_max_share'), 0.5),
    coalesce((select case when v ~ '^\d+$' then v::integer end from s where key = 'points_claim_bonus'), 1000),
    coalesce((select case when v ~ '^\d+$' then v::integer end from s where key = 'points_claim_bonus_months'), 3),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_name_pillow'), 10),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_care_sheets'), 1),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_care_case'), 2),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_care_whole'), 5),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_care_month'), 5),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_sleep_night'), 1),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_visit'), 50),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_review'), 100),
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_google_review'), 50);
$$;

revoke execute on function public.points_settings() from public, anon, authenticated;
grant execute on function public.points_settings() to service_role;

-- As 20261031032017_points_never_expire.sql.
create view public.points_order_candidates with (security_invoker = true) as
with s as (select * from points_settings()),
o as (
  select
    o.id as order_id,
    o.customer_id,
    o.order_number,
    o.paid_at,
    o.delivered_at,
    greatest(o.subtotal - o.discount_amount - coalesce(o.amount_refunded, 0), 0) as base,
    not exists (
      select 1 from order_items i where i.order_id = o.id and coalesce(i.kind, 'goods') <> 'service'
    ) and exists (select 1 from order_items i where i.order_id = o.id) as service_only
  from orders o, s
  where s.launch_at is not null
    and o.paid_at is not null
    and o.paid_at >= s.launch_at
    and o.customer_id is not null
    and o.self_purchase_partner_id is null
    and o.status::text not in ('pending', 'cancelled', 'payment_failed', 'disputed')
    and not exists (select 1 from points_ledger l where l.order_id = o.id and l.kind = 'earn')
)
select
  o.order_id,
  o.customer_id,
  o.order_number,
  o.paid_at,
  o.delivered_at,
  o.base,
  floor(s.earn_per_dollar * o.base)::integer as points,
  case
    when o.service_only then o.paid_at + interval '30 days'
    when o.delivered_at is not null then o.delivered_at + interval '30 days'
  end as release_at
from o, s
where floor(s.earn_per_dollar * o.base) > 0
  and not is_partner_customer(o.customer_id);

revoke all on public.points_order_candidates from anon, authenticated;

-- As 20261108100100_past_purchase_points.sql.
create view public.points_past_purchase_candidates with (security_invoker = true) as
with s as (select earn_per_dollar from points_settings())
select
  m.customer_id,
  m.shopify_orders_count,
  m.shopify_amount_spent,
  floor(s.earn_per_dollar * m.shopify_amount_spent)::integer as points
from migrated_customers m, s
where floor(s.earn_per_dollar * m.shopify_amount_spent) > 0
  and not exists (
    select 1 from points_ledger l where l.customer_id = m.customer_id and l.kind = 'past_purchases'
  )
  and not is_partner_customer(m.customer_id);

revoke all on public.points_past_purchase_candidates from anon, authenticated;
grant select on public.points_past_purchase_candidates to service_role;

-- As 20261117100000_explore_welcome_points.sql.
create view public.admin_points_summary with (security_invoker = true) as
with m as (select date_trunc('month', now() at time zone 'Asia/Singapore') at time zone 'Asia/Singapore' as start),
l as (select l.*, l.created_at >= m.start as this_month from points_ledger l, m)
select
  coalesce(sum(points), 0)::bigint                                                         as outstanding_points,
  (select coalesce(sum(points), 0) from points_order_candidates)::bigint                   as pending_points,
  coalesce(-sum(points) filter (where kind in ('spend', 'spend_release')), 0)::bigint      as spent_points,
  coalesce(-sum(points) filter (where kind in ('spend', 'spend_release') and this_month), 0)::bigint as spent_points_month,
  coalesce(-sum(points) filter (where kind = 'clawback'), 0)::bigint                       as clawed_back_points,
  coalesce(-sum(points) filter (where kind = 'clawback' and this_month), 0)::bigint        as clawed_back_points_month,
  coalesce(sum(points) filter (where kind = 'earn'), 0)::bigint                            as earned_points,
  count(*) filter (where kind = 'claim_bonus')                                             as claim_bonuses,
  count(distinct customer_id)                                                              as customers_with_entries,
  count(*) filter (where kind = 'milestone_bonus')                                         as milestone_bonuses,
  coalesce(sum(points) filter (where kind = 'milestone_bonus'), 0)::bigint                 as milestone_bonus_points,
  count(*) filter (where kind = 'past_purchases')                                          as past_purchase_grants,
  coalesce(sum(points) filter (where kind = 'past_purchases'), 0)::bigint                  as past_purchase_points,
  count(*) filter (where kind = 'welcome_bonus')                                           as welcome_bonuses,
  coalesce(sum(points) filter (where kind = 'welcome_bonus'), 0)::bigint                   as welcome_bonus_points,
  coalesce(sum(points) filter (where kind = 'explore_flower'), 0)::bigint                  as flower_points
from l;

revoke all on public.admin_points_summary from anon, authenticated;
grant select on public.admin_points_summary to service_role;

-- ---------------------------------------------------------------------
-- 7. The writers
-- ---------------------------------------------------------------------

-- A Tick. Refuses a wash still ahead (Singapore today), a wash due before the
-- Wash day last changed (customers.wash_day_set_on), and a pillow count below
-- 1 or above the pillows the Customer can hold; the caller passes the count
-- its schedule worked out (lib/care/schedule.ts, lib/care/server.ts). The most
-- it can be: each pillow bought here and not returned, and one for each person
-- on the account with a Pillow on record from a Staff link (customer_pillows)
-- or from a Fitting record with a Shopify-era order (customer_fittings and
-- migrated_customers.shopify_orders_count). One tick per round:
-- a tick of the same task within 6 days of one already there (the same wash,
-- or the same round moved by a change of wash day) writes nothing and returns
-- 0, and a whole wash fewer than 300 days from a whole wash already ticked is
-- refused, as tickedTooClose in lib/care/schedule.ts. The Customer's row is
-- locked first, so two ticks at once on different days cannot both pass
-- those checks. The tick is kept when it pays nothing.
create or replace function public.record_care_tick(
  p_customer_id uuid,
  p_task        text,
  p_due_on      date,
  p_pillows     integer
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s        record;
  v_held   integer;
  v_tick   uuid;
  v_amount integer;
  v_points integer;
  v_id     uuid;
begin
  if p_customer_id is null or p_task is null or p_task not in ('sheets', 'case', 'whole') or p_due_on is null then
    raise exception 'record_care_tick: a Customer, a task (sheets, case or whole) and a date are needed'
      using errcode = 'check_violation';
  end if;
  if p_due_on > (now() at time zone 'Asia/Singapore')::date then
    raise exception 'record_care_tick: the wash of % is still ahead', p_due_on
      using errcode = 'check_violation';
  end if;
  select coalesce(sum(greatest(i.quantity - coalesce(i.returned_quantity, 0), 0)), 0)::integer
    into v_held
    from customer_purchase_lines c
    join order_items i on i.id = c.order_item_id
   where c.customer_id = p_customer_id
     and c.product_type = 'pillow';
  select v_held + count(*)::integer
    into v_held
    from (
      select l.sleeper_id from customer_pillows l where l.customer_id = p_customer_id
      union
      select f.sleeper_id from customer_fittings f
       where f.customer_id = p_customer_id
         and exists (select 1 from migrated_customers m
                      where m.customer_id = p_customer_id and m.shopify_orders_count > 0)
    ) on_record;
  if p_pillows is null or p_pillows < 1 or p_pillows > v_held then
    raise exception 'record_care_tick: % pillows, and the Customer holds %', p_pillows, v_held
      using errcode = 'check_violation';
  end if;

  perform 1 from customers where id = p_customer_id for update;
  if exists (
    select 1 from care_ticks t
     where t.customer_id = p_customer_id
       and t.task = p_task
       and abs(t.due_on - p_due_on) < 7
  ) then
    return 0;
  end if;
  if p_task = 'whole' and exists (
    select 1 from care_ticks t
     where t.customer_id = p_customer_id
       and t.task = 'whole'
       and abs(t.due_on - p_due_on) < 300
  ) then
    raise exception 'record_care_tick: a whole wash was ticked fewer than 300 days from %', p_due_on
      using errcode = 'check_violation';
  end if;
  if p_due_on < (select c.wash_day_set_on from customers c where c.id = p_customer_id) then
    raise exception 'record_care_tick: the wash of % was due before the wash day changed', p_due_on
      using errcode = 'check_violation';
  end if;

  insert into care_ticks (customer_id, task, due_on, pillows)
  values (p_customer_id, p_task, p_due_on, p_pillows)
  on conflict on constraint care_ticks_one_per_wash do nothing
  returning id into v_tick;
  if v_tick is null then
    return 0;
  end if;

  select * into s from points_settings();
  v_amount := case p_task when 'sheets' then s.care_sheets when 'case' then s.care_case else s.care_whole end;
  if not s.enabled or v_amount <= 0 or is_partner_customer(p_customer_id) then
    return 0;
  end if;
  v_points := v_amount * p_pillows;

  insert into points_ledger (customer_id, kind, points, activity_key, note)
  values (
    p_customer_id, 'care_done', v_points, p_task || ':' || to_char(p_due_on, 'YYYY-MM-DD'),
    case p_task when 'sheets' then 'Cover sheets' when 'case' then 'Pillow cases' else 'Whole pillow' end
      || ', ' || to_char(p_due_on, 'FMDD Mon YYYY') || ', ' || p_pillows
      || case when p_pillows = 1 then ' pillow' else ' pillows' end
  )
  on conflict (customer_id, kind, activity_key) where activity_key is not null do nothing
  returning id into v_id;
  if v_id is null then
    return 0;
  end if;

  update care_ticks set points_ledger_id = v_id where id = v_tick;
  return v_points;
end;
$$;

revoke execute on function public.record_care_tick(uuid, text, date, integer) from public, anon, authenticated;
grant execute on function public.record_care_tick(uuid, text, date, integer) to service_role;

-- Month complete, once per Customer and month ('YYYY-MM'). The caller's
-- schedule decides the month is complete (no wash of it open or ahead, and
-- every one not moved on ticked); this refuses a month still ahead and pays
-- nothing for a month with no tick.
create or replace function public.grant_care_month(
  p_customer_id uuid,
  p_month       text
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s       record;
  v_start date;
  v_id    uuid;
begin
  if p_customer_id is null or p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'grant_care_month: a Customer and a month (YYYY-MM) are needed'
      using errcode = 'check_violation';
  end if;
  v_start := to_date(p_month || '-01', 'YYYY-MM-DD');
  if v_start > date_trunc('month', now() at time zone 'Asia/Singapore')::date then
    raise exception 'grant_care_month: % is still ahead', p_month
      using errcode = 'check_violation';
  end if;
  if not exists (
    select 1 from care_ticks t
     where t.customer_id = p_customer_id
       and t.due_on >= v_start
       and t.due_on < (v_start + interval '1 month')::date
  ) then
    return 0;
  end if;

  select * into s from points_settings();
  if not s.enabled or s.care_month <= 0 or is_partner_customer(p_customer_id) then
    return 0;
  end if;

  insert into points_ledger (customer_id, kind, points, activity_key, note)
  values (p_customer_id, 'care_month', s.care_month, p_month, 'Every wash of ' || to_char(v_start, 'FMMonth YYYY'))
  on conflict (customer_id, kind, activity_key) where activity_key is not null do nothing
  returning id into v_id;
  return case when v_id is null then 0 else s.care_month end;
end;
$$;

revoke execute on function public.grant_care_month(uuid, text) from public, anon, authenticated;
grant execute on function public.grant_care_month(uuid, text) to service_role;

-- A night in the Sleep log: last night or the night before (Singapore), by
-- the evening it began. Saving it again changes it and pays nothing. A night
-- pays once, ever: the ledger keeps its date after the log is deleted. The
-- entry has no note, so nothing of the log reaches a Staff page.
create or replace function public.log_sleep_night(
  p_customer_id uuid,
  p_night       date,
  p_bedtime     time,
  p_woke_at     time,
  p_feel        text
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s       record;
  v_today date := (now() at time zone 'Asia/Singapore')::date;
  v_id    uuid;
begin
  if p_customer_id is null or p_night is null or p_night not in (v_today - 1, v_today - 2) then
    raise exception 'log_sleep_night: only last night (%) or the night before (%)', v_today - 1, v_today - 2
      using errcode = 'check_violation';
  end if;
  if p_bedtime is null or p_woke_at is null
     or (p_feel is not null and p_feel not in ('too_low', 'just_right', 'too_high')) then
    raise exception 'log_sleep_night: a bedtime, a wake time and a feel (too_low, just_right, too_high or none)'
      using errcode = 'check_violation';
  end if;

  insert into sleep_nights (customer_id, night, bedtime, woke_at, feel)
  values (p_customer_id, p_night, p_bedtime, p_woke_at, p_feel)
  on conflict (customer_id, night) do update
     set bedtime = excluded.bedtime,
         woke_at = excluded.woke_at,
         feel = excluded.feel,
         updated_at = now();

  select * into s from points_settings();
  if not s.enabled or s.sleep_night <= 0 or is_partner_customer(p_customer_id) then
    return 0;
  end if;

  insert into points_ledger (customer_id, kind, points, activity_key)
  values (p_customer_id, 'sleep_logged', s.sleep_night, to_char(p_night, 'YYYY-MM-DD'))
  on conflict (customer_id, kind, activity_key) where activity_key is not null do nothing
  returning id into v_id;
  return case when v_id is null then 0 else s.sleep_night end;
end;
$$;

revoke execute on function public.log_sleep_night(uuid, date, time, time, text) from public, anon, authenticated;
grant execute on function public.log_sleep_night(uuid, date, time, time, text) to service_role;

-- A visit Staff marked attended pays its Customer once, however many pillows
-- came. Nothing while the booking is not attended.
create or replace function public.grant_visit_attended(p_booking_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v  record;
  s  record;
  v_id uuid;
begin
  select b.customer_id, b.status, b.product_label
    into v
    from readjustment_bookings b
   where b.id = p_booking_id
     for update;
  if not found or v.status <> 'attended' or v.customer_id is null then
    return 0;
  end if;

  select * into s from points_settings();
  if not s.enabled or s.visit <= 0 or is_partner_customer(v.customer_id) then
    return 0;
  end if;

  insert into points_ledger (customer_id, kind, points, activity_key, note)
  values (v.customer_id, 'visit_attended', s.visit, p_booking_id::text, left('Re-adjustment visit, ' || v.product_label, 300))
  on conflict (customer_id, kind, activity_key) where activity_key is not null do nothing
  returning id into v_id;
  return case when v_id is null then 0 else s.visit end;
end;
$$;

revoke execute on function public.grant_visit_attended(uuid) from public, anon, authenticated;
grant execute on function public.grant_visit_attended(uuid) to service_role;

-- A Shop review Staff approved, whatever the stars, once per Customer and
-- product: only a Premium Mpillow, Basic Mpillow or Mbolster review with an
-- Order, where customer_purchase_lines shows that Customer's paid line of
-- that product on that Order.
create or replace function public.grant_review_checked(p_review_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v  record;
  s  record;
  v_id uuid;
begin
  select r.customer_id, r.order_id, r.product_id, r.status::text as status, p.slug
    into v
    from product_reviews r
    join products p on p.id = r.product_id
   where r.id = p_review_id
     for update of r;
  if not found
     or v.status <> 'approved'
     or v.customer_id is null
     or v.order_id is null
     or v.slug not in ('mpillow-premium', 'mpillow-basic', 'mbolster')
     or not exists (
       select 1
         from customer_purchase_lines c
        where c.customer_id = v.customer_id
          and c.order_id = v.order_id
          and case v.slug
                when 'mpillow-premium' then c.product_type = 'pillow' and c.tier = 'premium'
                when 'mpillow-basic' then c.product_type = 'pillow' and c.tier = 'basic'
                else c.product_type = 'bolster'
              end
     ) then
    return 0;
  end if;

  select * into s from points_settings();
  if not s.enabled or s.review <= 0 or is_partner_customer(v.customer_id) then
    return 0;
  end if;

  insert into points_ledger (customer_id, kind, points, activity_key, note)
  values (
    v.customer_id, 'review_checked', s.review, v.product_id::text,
    'Review of the ' || case v.slug when 'mpillow-premium' then 'Premium Mpillow' when 'mpillow-basic' then 'Basic Mpillow' else 'Mbolster' end
  )
  on conflict (customer_id, kind, activity_key) where activity_key is not null do nothing
  returning id into v_id;
  return case when v_id is null then 0 else s.review end;
end;
$$;

revoke execute on function public.grant_review_checked(uuid) from public, anon, authenticated;
grant execute on function public.grant_review_checked(uuid) to service_role;

-- A Linked Google review, whatever the stars, once per Customer: only while
-- a Staff link to that Customer exists (customer_google_reviews).
create or replace function public.grant_google_review_linked(p_customer_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s    record;
  v_id uuid;
begin
  if p_customer_id is null
     or not exists (select 1 from customer_google_reviews l where l.customer_id = p_customer_id) then
    return 0;
  end if;

  select * into s from points_settings();
  if not s.enabled or s.google_review <= 0 or is_partner_customer(p_customer_id) then
    return 0;
  end if;

  insert into points_ledger (customer_id, kind, points, activity_key)
  values (p_customer_id, 'google_review_linked', s.google_review, 'google')
  on conflict (customer_id, kind, activity_key) where activity_key is not null do nothing
  returning id into v_id;
  return case when v_id is null then 0 else s.google_review end;
end;
$$;

revoke execute on function public.grant_google_review_linked(uuid) from public, anon, authenticated;
grant execute on function public.grant_google_review_linked(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 8. When each person's washes start
-- ---------------------------------------------------------------------
create table if not exists public.care_starts (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid not null references public.customers(id) on delete cascade,
  sleeper_id    uuid null,
  order_item_id uuid null references public.order_items(id) on delete cascade,
  unit          integer null check (unit >= 1),
  starts_on     date not null,
  source        text not null check (source in ('delivered', 'imported', 'fitted', 'linked')),
  created_at    timestamptz not null default now(),
  constraint care_starts_key unique nulls not distinct (customer_id, sleeper_id, order_item_id, unit),
  constraint care_starts_pillow check ((order_item_id is null) = (unit is null)),
  constraint care_starts_source check ((order_item_id is not null) = (source = 'delivered')),
  constraint care_starts_pillow_no_person check (order_item_id is null or sleeper_id is null),
  constraint care_starts_sleeper_fkey foreign key (sleeper_id, customer_id)
    references public.customer_sleepers (id, customer_id) on delete cascade
);

alter table public.care_starts enable row level security;
revoke all on public.care_starts from anon, authenticated, service_role;
grant select, insert on public.care_starts to service_role;

comment on table public.care_starts is
  'The Singapore day washes start, set once and never changed (owner, 2026-12-19). No pillow (order_item_id null): a person''s Pillow on record (sleeper_id null: the account holder), never a delivery. With a pillow (no person): its delivery day, one row per pillow. Person rows written by this migration for everyone with a Pillow on record, then every row by lib/care/server.ts the first time it works one out. Server-only.';

insert into public.care_starts (customer_id, sleeper_id, starts_on, source)
select p.customer_id, p.sleeper_id, s.starts_on, s.source
  from (
    select l.customer_id, l.sleeper_id from public.customer_pillows l
    union
    select f.customer_id, f.sleeper_id
      from public.customer_fittings f
      join public.migrated_customers m on m.customer_id = f.customer_id and m.shopify_orders_count > 0
  ) p
  cross join lateral (
    select c.starts_on, c.source
      from (
        select (m.imported_at at time zone 'Asia/Singapore')::date, 'imported', 1
          from public.migrated_customers m
         where m.customer_id = p.customer_id and m.shopify_orders_count > 0
        union all
        select min((f.fitted_at at time zone 'Asia/Singapore')::date), 'fitted', 2
          from public.customer_fittings f
         where f.customer_id = p.customer_id and f.sleeper_id is not distinct from p.sleeper_id
        having count(*) > 0
        union all
        select (l.linked_at at time zone 'Asia/Singapore')::date, 'linked', 3
          from public.customer_pillows l
         where l.customer_id = p.customer_id and l.sleeper_id is not distinct from p.sleeper_id
      ) c (starts_on, source, rank)
     order by c.rank
     limit 1
  ) s
 where s.starts_on <= (now() at time zone 'Asia/Singapore')::date
on conflict (customer_id, sleeper_id, order_item_id, unit) do nothing;
