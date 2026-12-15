-- 10 points per pillow or bolster named (ADR 0064; ADR 0030 amended the same
-- day; .claude/PRD-sleepers/issues/05-points.md).
--
-- The Customer earns points the first time they press Save on "Who is this
-- for?" in their account for a unit of a paid Order they still have. "For me"
-- earns the same as a name. Once per unit, ever: a unit's answer row keeps the
-- ledger entry that paid it, so save, remove, save again, or a change, pays
-- nothing more. Only another pillow or bolster bought earns again.
--
-- 1. points_ledger gains the kind `pillow_named` (+).
-- 2. order_item_sleepers.points_ledger_id: the entry that paid the unit.
-- 3. `points_name_pillow` (default 10) is read by points_settings(), as
--    `name_pillow`. Its return type grows, so the function and the three views
--    that read it are dropped and created again, each as its latest migration
--    left it: points_order_candidates (20261031032017), admin_points_summary
--    (20261117100000) and points_past_purchase_candidates (20261108100100).
--    No table, column or row is dropped.
-- 4. grant_pillow_named_points(customer, order line, unit): the one writer of
--    the kind. The caller is the Customer's Save, in the same transaction as
--    the answer it writes (answered_by 'customer', removed_at null). It pays
--    only when the unit has no entry yet, its answer is the Customer's own and
--    not removed, the line is a pillow or bolster (customer_purchase_lines),
--    the Order is that Customer's, paid and not a partner's self-purchase
--    (ADR 0030 e), the unit is not returned (unit <= quantity -
--    returned_quantity), Points are enabled, the amount is above 0 and the
--    Customer is not a partner. The unit's row is locked, so two Saves at once
--    write one entry. Returns the points granted, 0 when none.
-- 5. save_customer_answer(customer, order line, unit, sleeper): the Customer's
--    Save of "Who is this for?" (lib/sleepers/customer-answer.ts), in one
--    transaction: refuses a line that is not that Customer's held pillow or
--    bolster on a counted Order, upserts the unit's answer as the Customer's
--    (sleeper null: for me), then calls the grant. Returns the points granted.
--    Remove is not here: it never grants and never clears points_ledger_id.
--
-- Not counted towards a Milestone bonus: points_milestone_progress counts only
-- `earn` less `clawback` (rule t). Not taken back on a return.
-- ponytail: no clawback at S$0.10 a unit; add one if a pattern of buy, name,
-- return shows in the ledger.
--
-- Server-only, like the ledger: nothing granted to anon or authenticated.
-- Idempotent.

-- ---------------------------------------------------------------------
-- 1. The ledger: `pillow_named`
-- ---------------------------------------------------------------------
alter table public.points_ledger drop constraint if exists points_ledger_kind_check;
alter table public.points_ledger
  add constraint points_ledger_kind_check check (kind in
    ('earn', 'claim_bonus', 'milestone_bonus', 'past_purchases', 'welcome_bonus', 'explore_flower',
     'pillow_named', 'spend', 'spend_release', 'clawback', 'adjust'));

alter table public.points_ledger drop constraint if exists points_ledger_sign;
alter table public.points_ledger
  add constraint points_ledger_sign check (
    (kind in ('earn', 'claim_bonus', 'milestone_bonus', 'past_purchases', 'welcome_bonus', 'explore_flower',
              'pillow_named', 'spend_release') and points > 0)
    or (kind in ('spend', 'clawback') and points < 0)
    or kind = 'adjust'
  );

-- ---------------------------------------------------------------------
-- 2. The entry that paid a unit
-- ---------------------------------------------------------------------
alter table public.order_item_sleepers
  add column if not exists points_ledger_id uuid null references public.points_ledger(id) on delete set null;

create unique index if not exists order_item_sleepers_points_ledger_idx
  on public.order_item_sleepers (points_ledger_id)
  where points_ledger_id is not null;

comment on column public.order_item_sleepers.points_ledger_id is
  'The pillow_named entry that paid this unit (ADR 0064). Set once, by grant_pillow_named_points(); never cleared by a change or removal.';

-- ---------------------------------------------------------------------
-- 3. The setting
-- ---------------------------------------------------------------------
insert into public.site_settings (key, value) values ('points_name_pillow', '10')
on conflict (key) do nothing;

drop view if exists public.admin_points_summary;
drop view if exists public.points_order_candidates;
drop view if exists public.points_past_purchase_candidates;
drop function if exists public.points_settings();

-- As 20261108100200_points_earn_one.sql, with name_pillow appended.
create function public.points_settings()
returns table (
  enabled            boolean,
  launch_at          timestamptz,
  earn_per_dollar    numeric,
  min_redeem         integer,
  max_share          numeric,
  claim_bonus        integer,
  claim_bonus_months integer,
  name_pillow        integer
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
    coalesce((select case when v ~ '^\d{1,6}$' then v::integer end from s where key = 'points_name_pillow'), 10);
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
-- 4. The grant
-- ---------------------------------------------------------------------
create or replace function public.grant_pillow_named_points(
  p_customer_id   uuid,
  p_order_item_id uuid,
  p_unit          integer
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_answer record;
  v_line   record;
  s        record;
  v_id     uuid;
begin
  -- Two Saves at once: the second waits here, then sees the first's entry.
  select a.answered_by, a.removed_at, a.points_ledger_id
    into v_answer
    from order_item_sleepers a
   where a.order_item_id = p_order_item_id and a.unit = p_unit
     for update;
  if not found
     or v_answer.points_ledger_id is not null
     or v_answer.answered_by <> 'customer'
     or v_answer.removed_at is not null then
    return 0;
  end if;

  select o.id as order_id, o.order_number, o.customer_id, o.paid_at, o.status::text as status,
         o.self_purchase_partner_id, i.quantity, coalesce(i.returned_quantity, 0) as returned_quantity
    into v_line
    from order_items i
    join orders o on o.id = i.order_id
   where i.id = p_order_item_id;
  if not found
     or v_line.customer_id is distinct from p_customer_id
     or v_line.paid_at is null
     or v_line.status in ('pending', 'cancelled', 'refunded', 'payment_failed', 'disputed')
     or v_line.self_purchase_partner_id is not null
     or p_unit > v_line.quantity - v_line.returned_quantity
     or not exists (
       select 1 from customer_purchase_lines c
        where c.order_item_id = p_order_item_id and c.product_type in ('pillow', 'bolster')
     ) then
    return 0;
  end if;

  select * into s from points_settings();
  if not s.enabled or s.name_pillow <= 0 or is_partner_customer(p_customer_id) then
    return 0;
  end if;

  insert into points_ledger (customer_id, kind, points, order_id, note)
  values (
    p_customer_id, 'pillow_named', s.name_pillow, v_line.order_id,
    'Order ' || v_line.order_number || case when v_line.quantity > 1 then ', unit ' || p_unit else '' end
  )
  returning id into v_id;

  update order_item_sleepers
     set points_ledger_id = v_id
   where order_item_id = p_order_item_id and unit = p_unit;

  return s.name_pillow;
end;
$$;

revoke execute on function public.grant_pillow_named_points(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.grant_pillow_named_points(uuid, uuid, integer) to service_role;

-- ---------------------------------------------------------------------
-- 5. The Customer's Save
-- ---------------------------------------------------------------------
create or replace function public.save_customer_answer(
  p_customer_id   uuid,
  p_order_item_id uuid,
  p_unit          integer,
  p_sleeper_id    uuid
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if p_customer_id is null or not exists (
    select 1
      from customer_purchase_lines c
      join order_items i on i.id = c.order_item_id
     where c.order_item_id = p_order_item_id
       and c.customer_id = p_customer_id
       and c.product_type in ('pillow', 'bolster')
       and p_unit between 1 and i.quantity - coalesce(i.returned_quantity, 0)
  ) then
    raise exception 'unit % of order line % is not a pillow or bolster Customer % holds', p_unit, p_order_item_id, p_customer_id
      using errcode = 'check_violation';
  end if;

  insert into order_item_sleepers (order_item_id, unit, sleeper_id, answered_by, answered_at, removed_at)
  values (p_order_item_id, p_unit, p_sleeper_id, 'customer', now(), null)
  on conflict (order_item_id, unit) do update
     set sleeper_id = excluded.sleeper_id,
         answered_by = 'customer',
         answered_at = now(),
         removed_at = null;

  return grant_pillow_named_points(p_customer_id, p_order_item_id, p_unit);
end;
$$;

revoke execute on function public.save_customer_answer(uuid, uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.save_customer_answer(uuid, uuid, integer, uuid) to service_role;
