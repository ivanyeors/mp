-- Points on the pay page of an in-person Order (ADR 0066; PRD
-- in-person-customisation-payment, slice 06).
--
-- The Order that Pay makes for a Staff-device customisation (it carries a
-- Result's build: an order_items.customization_snapshot with result_id, and
-- a Payment link) may take points on its pay page, by its own Customer, once
-- the in-person notice has run its 30 days.
--
-- apply_order_points: one transaction. Takes the per-Customer lock (as
-- reserve_points and adjust_points do), then the Order's, checks everything
-- again under them, writes the `spend` entry and reprices the Order: its
-- points_spent and points_discount, discount_amount, tax_amount and total
-- together, and clears stripe_session_id (the caller expired that Checkout
-- first). Two presses at once queue on the lock; the second finds the first's
-- spend and answers 'already'. Its cap is the shop checkout's rule (whole
-- dollars, at most points_max_share of the products' price after any coupon,
-- and never all of it), with Service fee lines left out of that price.
--
-- remove_order_points: the customer takes the points off before paying. Writes
-- the `spend_release` and puts the Order's figures back. points_ledger allows
-- one spend and one release per Order, so points removed cannot be applied to
-- that Order again ('used').
--
-- release_points and release_stale_point_reservations now leave alone an
-- Order with a Payment link until it is cancelled. While it is unpaid and not
-- cancelled it can still be paid at its reduced total: its link may be live,
-- a payment may have failed and be retried, and a Checkout opened just before
-- the link expired lives on for a while after. Cancelling closes that Checkout
-- first (the cancel route, lib/staff-orders/expire.ts for an expired link),
-- then releases. A Staff order without points has no spend, so nothing else
-- changes for it.
--
-- The gate: site_settings key `points_in_person_notice_at`, the day the
-- customers were told (YYYY-MM-DD, Singapore). Unset, or not a real day
-- (2026-02-31), means off. Points are
-- taken here only from midnight Singapore time 30 days after it.
--
-- Safe before the code ships: no Order has in-person points until the code
-- calls apply_order_points, and the two changed functions differ only for an
-- unpaid Order with a Payment link, which has no points today.
-- Server-only, like the ledger. Idempotent.

create or replace function public.in_person_points_from()
returns timestamptz
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_day text;
begin
  select btrim(value) into v_day from site_settings where key = 'points_in_person_notice_at';
  if v_day is null or v_day !~ '^\d{4}-\d{2}-\d{2}$' then
    return null;
  end if;
  return (v_day || 'T00:00:00+08:00')::timestamptz + interval '30 days';
exception
  when datetime_field_overflow or invalid_datetime_format then
    return null;
end;
$$;

revoke execute on function public.in_person_points_from() from public, anon, authenticated;
grant execute on function public.in_person_points_from() to service_role;

-- Returns 'reserved', 'already' (this amount is already applied), or why not:
--   customer      no such Customer
--   disabled      points are off or not launched
--   not_yet       the in-person notice is unset or its 30 days have not run
--   partner       a partner holds no points
--   step          not a positive multiple of 100 (S$1)
--   minimum       below points_min_redeem
--   order         no such Order, or not an in-person Order with a Payment link
--   owner         the Order belongs to another Customer
--   paid          the Order is paid
--   closed        the Order is not awaiting payment
--   expired       its Payment link has expired
--   changed       the Order changed since the caller read it (its total, its
--                 Checkout, or points applied by another press)
--   used          points were applied and removed: not again on this Order
--   cap           above the cap
--   reprice       p_tax_amount / p_total do not follow from the points
--   insufficient  the balance, read under the lock, is short
create or replace function public.apply_order_points(
  p_order_id uuid,
  p_customer_id uuid,
  p_points integer,
  p_expect_total numeric,
  p_expect_session text,
  p_tax_amount numeric,
  p_total numeric,
  p_now timestamptz default now()
)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s           record;
  o           record;
  v_from      timestamptz;
  v_expires   timestamptz;
  v_services  numeric;
  v_base      numeric;
  v_cap       integer;
  v_discount  numeric;
  v_spend     integer;
  v_available integer;
  v_exclusive boolean;
begin
  perform 1 from customers where id = p_customer_id for update;
  if not found then
    return 'customer';
  end if;

  select * into s from points_settings();
  if not s.enabled or s.launch_at is null or s.launch_at > p_now then
    return 'disabled';
  end if;
  v_from := in_person_points_from();
  if v_from is null or v_from > p_now then
    return 'not_yet';
  end if;
  if is_partner_customer(p_customer_id) then
    return 'partner';
  end if;
  if p_points is null or p_points <= 0 or p_points % 100 <> 0 then
    return 'step';
  end if;
  if p_points < s.min_redeem then
    return 'minimum';
  end if;

  select id, customer_id, status::text as status, paid_at, subtotal, shipping_amount, discount_amount, tax_amount, total,
         points_spent, points_discount, stripe_session_id
    into o
    from orders where id = p_order_id for update;
  if not found then
    return 'order';
  end if;
  v_exclusive := o.tax_amount > 0
    and o.total = round(o.subtotal - o.discount_amount + o.shipping_amount + o.tax_amount, 2);
  select expires_at into v_expires from order_payment_links where order_id = p_order_id;
  if v_expires is null
     or not exists (
       select 1 from order_items i
        where i.order_id = p_order_id and i.customization_snapshot ? 'result_id'
     ) then
    return 'order';
  end if;
  if o.customer_id is distinct from p_customer_id then
    return 'owner';
  end if;
  if o.paid_at is not null then
    return 'paid';
  end if;
  if o.status not in ('pending', 'payment_failed') then
    return 'closed';
  end if;
  if v_expires <= p_now then
    return 'expired';
  end if;

  select points into v_spend from points_ledger where order_id = p_order_id and kind = 'spend';
  if found then
    if exists (select 1 from points_ledger where order_id = p_order_id and kind = 'spend_release') then
      return 'used';
    end if;
    if -v_spend = p_points and o.points_spent = p_points then
      return 'already';
    end if;
    return 'changed';
  end if;
  if o.points_spent <> 0
     or o.total <> p_expect_total
     or o.stripe_session_id is distinct from p_expect_session then
    return 'changed';
  end if;

  select coalesce(sum(i.total_price), 0) into v_services
    from order_items i where i.order_id = p_order_id and i.kind = 'service';
  v_base := o.subtotal - v_services - o.discount_amount;
  v_cap := greatest(least(floor(s.max_share * v_base), ceil(v_base) - 1), 0)::integer * 100;
  if p_points > v_cap then
    return 'cap';
  end if;

  v_discount := p_points / 100.0;
  if p_tax_amount is null or p_total is null
     or p_tax_amount < 0 or p_tax_amount > o.tax_amount
     or p_total < 1
     or p_total <> round(o.total - v_discount - case when v_exclusive then o.tax_amount - p_tax_amount else 0 end, 2) then
    return 'reprice';
  end if;

  select coalesce(sum(points), 0) into v_available from points_ledger where customer_id = p_customer_id;
  if v_available < p_points then
    return 'insufficient';
  end if;

  insert into points_ledger (customer_id, kind, points, order_id)
  values (p_customer_id, 'spend', -p_points, p_order_id);

  update orders
     set points_spent = p_points,
         points_discount = v_discount,
         discount_amount = o.discount_amount + v_discount,
         tax_amount = p_tax_amount,
         total = p_total,
         stripe_session_id = null
   where id = p_order_id;
  return 'reserved';
end;
$$;

revoke execute on function public.apply_order_points(uuid, uuid, integer, numeric, text, numeric, numeric, timestamptz)
  from public, anon, authenticated;
grant execute on function public.apply_order_points(uuid, uuid, integer, numeric, text, numeric, numeric, timestamptz)
  to service_role;

-- Returns 'removed', or why not: 'none' (no points on it), 'order', 'owner',
-- 'paid', 'closed', 'changed' (as for apply), 'reprice'.
create or replace function public.remove_order_points(
  p_order_id uuid,
  p_customer_id uuid,
  p_expect_total numeric,
  p_expect_session text,
  p_tax_amount numeric,
  p_total numeric
)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  o           record;
  v_spend     record;
  v_rows      integer;
  v_exclusive boolean;
begin
  perform 1 from customers where id = p_customer_id for update;
  select id, customer_id, status::text as status, paid_at, subtotal, shipping_amount, discount_amount, tax_amount, total,
         points_spent, points_discount, stripe_session_id
    into o
    from orders where id = p_order_id for update;
  if not found or not exists (select 1 from order_payment_links where order_id = p_order_id) then
    return 'order';
  end if;
  if o.customer_id is distinct from p_customer_id then
    return 'owner';
  end if;
  if o.paid_at is not null then
    return 'paid';
  end if;
  if o.status not in ('pending', 'payment_failed') then
    return 'closed';
  end if;
  select customer_id, points into v_spend from points_ledger where order_id = p_order_id and kind = 'spend';
  if not found or o.points_spent = 0
     or exists (select 1 from points_ledger where order_id = p_order_id and kind = 'spend_release') then
    return 'none';
  end if;
  if o.total <> p_expect_total or o.stripe_session_id is distinct from p_expect_session then
    return 'changed';
  end if;
  v_exclusive := o.tax_amount > 0
    and o.total = round(o.subtotal - o.discount_amount + o.shipping_amount + o.tax_amount, 2);
  if p_tax_amount is null or p_total is null or p_tax_amount < o.tax_amount
     or p_total <> round(o.total + o.points_discount + case when v_exclusive then p_tax_amount - o.tax_amount else 0 end, 2) then
    return 'reprice';
  end if;

  insert into points_ledger (customer_id, kind, points, order_id)
  values (v_spend.customer_id, 'spend_release', -v_spend.points, p_order_id)
  on conflict (order_id, kind)
    where order_id is not null and kind in ('earn', 'spend', 'spend_release')
  do nothing;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    return 'none';
  end if;

  update orders
     set points_spent = 0,
         points_discount = 0,
         discount_amount = o.discount_amount - o.points_discount,
         tax_amount = p_tax_amount,
         total = p_total,
         stripe_session_id = null
   where id = p_order_id;
  return 'removed';
end;
$$;

revoke execute on function public.remove_order_points(uuid, uuid, numeric, text, numeric, numeric)
  from public, anon, authenticated;
grant execute on function public.remove_order_points(uuid, uuid, numeric, text, numeric, numeric)
  to service_role;

-- ---------------------------------------------------------------------
-- Release: as 20261021140000_points_spending.sql, and for an Order with a
-- Payment link only once it is cancelled.
-- ---------------------------------------------------------------------
create or replace function public.release_points(p_order_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  o       record;
  v_spend record;
  v_rows  integer;
begin
  select id, status::text as status, paid_at into o from orders where id = p_order_id for update;
  if not found or o.paid_at is not null or o.status not in ('pending', 'cancelled', 'payment_failed') then
    return false;
  end if;
  if o.status <> 'cancelled' and exists (select 1 from order_payment_links k where k.order_id = p_order_id) then
    return false;
  end if;

  select customer_id, points into v_spend from points_ledger where order_id = p_order_id and kind = 'spend';
  if not found then
    return false;
  end if;

  insert into points_ledger (customer_id, kind, points, order_id)
  values (v_spend.customer_id, 'spend_release', -v_spend.points, p_order_id)
  on conflict (order_id, kind)
    where order_id is not null and kind in ('earn', 'spend', 'spend_release')
  do nothing;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke execute on function public.release_points(uuid) from public, anon, authenticated;
grant execute on function public.release_points(uuid) to service_role;

-- ---------------------------------------------------------------------
-- The daily sweep: as before, and it leaves an Order with a Payment link alone
-- until it is cancelled.
-- ---------------------------------------------------------------------
create or replace function public.release_stale_point_reservations(p_now timestamptz default now())
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  r      record;
  v_done integer := 0;
begin
  for r in
    select l.order_id
      from points_ledger l
      join orders o on o.id = l.order_id
     where l.kind = 'spend'
       and o.paid_at is null
       and not exists (
         select 1 from points_ledger x where x.order_id = l.order_id and x.kind = 'spend_release'
       )
       and (
         o.status::text = 'cancelled'
         or not exists (select 1 from order_payment_links k where k.order_id = o.id)
       )
       and (
         o.status::text in ('cancelled', 'payment_failed')
         or (
           o.status::text = 'pending'
           and o.created_at <= p_now - interval '48 hours'
           and not o.needs_attention
           and not exists (
             select 1 from order_timeline t
              where t.order_id = o.id and t.event_type in ('payment_pending', 'total_mismatch')
           )
         )
       )
     order by l.created_at
  loop
    if release_points(r.order_id) then
      v_done := v_done + 1;
    end if;
  end loop;
  return v_done;
end;
$$;

revoke execute on function public.release_stale_point_reservations(timestamptz) from public, anon, authenticated;
grant execute on function public.release_stale_point_reservations(timestamptz) to service_role;
