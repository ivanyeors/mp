-- Unlink a Result linked by mistake: the Result goes back as it was before the
-- link, its Order moves with it, and the account loses the Points that Order
-- earned it (ADR 0051 amendment (k);
-- .claude/PRD-customer-account-view/issues/02-unlink-result.md).
--
-- unlink_result(results, account, order, to, email, staff): one transaction,
-- called by POST /api/results/[id]/customer/unlink, so the Results, the Order
-- and the Points move together or not at all. `results` is one object per
-- build of the pair being unlinked:
--   { id, was: { status, customer_email, updated_at },
--     set: { customer_id, customer_email, customer_phone, data } }
-- `was` is the row as Staff saw it; `set` is the row as it was before the link.
-- With no Order, `order`, `to` and `email` are null. It
--   - takes the per-Customer lock adjust_points, the spend and the refund
--     clawback take, on the account, then the Order's, then each Result's;
--   - refuses (returns a status, writes nothing):
--       'order_moved'     the Order is no longer on the account;
--       'other_lines'     it holds a goods line that is not one of these
--                         Results (an Order is never split; a Service line is
--                         part of its Result's build);
--       'returns', 'readjustments', 'reviews', 'review_requests'
--                         a return, a readjustment booking, a Shop review or a
--                         review request on the Order: each is the account's
--                         and would stay with it, away from its Order;
--       'points_applied'  unpaid, with the account's Points on it and not
--                         given back (they would pay for someone else's Order);
--       'accepting'       a Result is accepted, with or without its Order
--                         yet: its accept or capture is making the Order, for
--                         the Customer it read, right now, until it marks the
--                         Result captured (or it was interrupted and waits for
--                         Finish this Order);
--       'changed'         a Result is not as Staff saw it (status, account,
--                         email, last change), or not on this Order;
--   - puts each Result back: customer, email, phone and answers;
--   - takes back every Point the Order earned the account, each with its own
--     `clawback` entry, as clawback_points_for_refund writes one: negative, on
--     the Order, capped at what the account holds, a shortfall noted on the
--     entry and not chased, one per key in `refund_id` (here 'unlink:<the
--     entry taken back>'), so a second call takes nothing twice:
--       * the `earn` entry, less what refunds already took back;
--       * before release, its Pending points: the `earn` entry is written now
--         for the account and taken back at once, so the Order has its one
--         `earn` and never earns again, for anyone;
--       * each `pillow_named` entry on the Order;
--   - clears who each unit is for (sleeper_id null, removed_at set; the entry
--     that paid the unit stays on the row, so naming it again pays nothing):
--     those were the account's people, and an Order tied to them cannot change
--     Customer (orders_keep_sleeper_customer);
--   - moves the Order to the earlier email's Customer with that email, and
--     writes one Order timeline line. Its phone and shipping address stay as
--     they are: they are where it goes, whoever's account it is on.
-- Points spent on the Order stay spent. Nothing is given to the new Customer:
-- Points are never transferred. Returns a jsonb with `status` ('unlinked' or
-- why not), the points taken and owed, and one row per entry taken back.
--
-- points_milestone_progress counts every `earn` less every `clawback`, but a
-- `pillow_named` entry never moved it (20261215120000), so neither does its
-- take-back: the view now skips a clawback keyed 'unlink:<a pillow_named
-- entry>'. Its columns are unchanged.
--
-- Server-only: nothing granted to anon or authenticated. Idempotent.

create or replace function public.unlink_result(
  p_results  jsonb,
  p_account  uuid,
  p_order_id uuid,
  p_to       uuid,
  p_email    text,
  p_staff    text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ids       uuid[];
  v_result    jsonb;
  v_row       record;
  v_order     record;
  v_pending   integer;
  v_available integer;
  v_entry     record;
  v_owed      integer;
  v_take      integer;
  v_taken     integer := 0;
  v_short     integer := 0;
  v_entries   jsonb := '[]'::jsonb;
  v_cleared   integer;
  v_email     text := lower(btrim(coalesce(p_email, '')));
begin
  if p_account is null or jsonb_typeof(p_results) is distinct from 'array' or jsonb_array_length(p_results) = 0 then
    raise exception 'An unlink names the account and the Results it puts back' using errcode = 'check_violation';
  end if;
  select array_agg((value->>'id')::uuid order by (value->>'id')::uuid) into v_ids from jsonb_array_elements(p_results);
  if exists (select 1 from jsonb_array_elements(p_results) where jsonb_typeof(value->'set'->'data') is distinct from 'object') then
    raise exception 'Each Result is put back with its answers' using errcode = 'check_violation';
  end if;
  if p_order_id is not null then
    if p_to is null or p_to = p_account then
      raise exception 'An unlink moves an Order from one Customer to another' using errcode = 'check_violation';
    end if;
    if v_email = '' then
      raise exception 'An Order keeps an email' using errcode = 'check_violation';
    end if;
    perform 1 from customers where id = p_to;
    if not found then
      raise exception 'No such customer' using errcode = 'no_data_found';
    end if;

    perform 1 from customers where id = p_account for update;
    select id, order_number, customer_id, paid_at into v_order from orders where id = p_order_id for update;
    if not found or v_order.customer_id is distinct from p_account then
      return jsonb_build_object('status', 'order_moved');
    end if;
    if exists (
      select 1 from order_items i
       where i.order_id = p_order_id
         and coalesce(i.kind, 'goods') <> 'service'
         and coalesce(i.customization_snapshot->>'result_id', '') <> all (v_ids::text[])
    ) then
      return jsonb_build_object('status', 'other_lines');
    end if;
    if exists (select 1 from rma_requests where order_id = p_order_id) then
      return jsonb_build_object('status', 'returns');
    end if;
    if exists (
      select 1 from readjustment_bookings b
       where b.fee_order_id = p_order_id
          or b.order_item_id in (select i.id from order_items i where i.order_id = p_order_id)
    ) then
      return jsonb_build_object('status', 'readjustments');
    end if;
    if exists (select 1 from product_reviews where order_id = p_order_id) then
      return jsonb_build_object('status', 'reviews');
    end if;
    if exists (select 1 from customer_review_requests where order_id = p_order_id) then
      return jsonb_build_object('status', 'review_requests');
    end if;
    if v_order.paid_at is null
       and exists (select 1 from points_ledger where order_id = p_order_id and kind = 'spend')
       and not exists (select 1 from points_ledger where order_id = p_order_id and kind = 'spend_release') then
      return jsonb_build_object('status', 'points_applied');
    end if;
  end if;

  perform 1 from mp_config_responses where id = any (v_ids) order by id for update;
  for v_result in select value from jsonb_array_elements(p_results) loop
    select status, customer_id, customer_email, updated_at, order_id into v_row
      from mp_config_responses where id = (v_result->>'id')::uuid;
    if not found then
      return jsonb_build_object('status', 'changed');
    end if;
    if v_row.status = 'accepted' then
      return jsonb_build_object('status', 'accepting');
    end if;
    if v_row.customer_id is distinct from p_account
       or v_row.order_id is distinct from p_order_id
       or v_row.status is distinct from v_result->'was'->>'status'
       or v_row.customer_email is distinct from v_result->'was'->>'customer_email'
       or v_row.updated_at is distinct from (v_result->'was'->>'updated_at')::timestamptz then
      return jsonb_build_object('status', 'changed');
    end if;
  end loop;

  update mp_config_responses m
     set customer_id = (r.value->'set'->>'customer_id')::uuid,
         customer_email = r.value->'set'->>'customer_email',
         customer_phone = r.value->'set'->>'customer_phone',
         data = r.value->'set'->'data'
    from jsonb_array_elements(p_results) r
   where m.id = (r.value->>'id')::uuid;

  if p_order_id is null then
    return jsonb_build_object('status', 'unlinked', 'points_taken', 0, 'points_short', 0, 'entries', '[]'::jsonb);
  end if;

  select greatest(coalesce(sum(points), 0), 0)::integer into v_available from points_ledger where customer_id = p_account;

  if not exists (select 1 from points_ledger where order_id = p_order_id and kind = 'earn') then
    select c.points into v_pending from points_order_candidates c where c.order_id = p_order_id and c.customer_id = p_account;
    if coalesce(v_pending, 0) > 0 then
      insert into points_ledger (customer_id, kind, points, order_id, note)
      values (p_account, 'earn', v_pending, p_order_id,
              format('Pending points of Order %s, released to be taken back: its Result was unlinked.', v_order.order_number));
      v_available := v_available + v_pending;
    end if;
  end if;

  for v_entry in
    select e.id, e.kind,
           case when e.kind = 'earn'
                then e.points + coalesce((
                       select sum(r.points) from points_ledger r
                        where r.order_id = p_order_id and r.customer_id = p_account and r.kind = 'clawback'
                          and coalesce(r.refund_id, '') not like 'unlink:%'), 0)
                else e.points
           end::integer as owed
      from points_ledger e
     where e.order_id = p_order_id
       and e.customer_id = p_account
       and e.kind in ('earn', 'pillow_named')
       and not exists (select 1 from points_ledger c where c.kind = 'clawback' and c.refund_id = 'unlink:' || e.id)
     order by (e.kind = 'earn') desc, e.created_at, e.id
  loop
    v_owed := greatest(v_entry.owed, 0);
    v_take := least(v_owed, v_available);
    if v_take > 0 then
      insert into points_ledger (customer_id, kind, points, order_id, refund_id, note)
      values (
        p_account, 'clawback', -v_take, p_order_id, 'unlink:' || v_entry.id,
        case when v_take < v_owed
             then format('Result unlinked: Order %s moved to another account. %s points owed; %s were available. %s not taken back.',
                         v_order.order_number, v_owed, v_take, v_owed - v_take)
             else format('Result unlinked: Order %s moved to another account.', v_order.order_number)
        end
      );
      v_available := v_available - v_take;
    end if;
    v_taken := v_taken + v_take;
    v_short := v_short + (v_owed - v_take);
    v_entries := v_entries || jsonb_build_object('entry_id', v_entry.id, 'kind', v_entry.kind, 'owed', v_owed, 'taken', v_take);
  end loop;

  update order_item_sleepers a
     set sleeper_id = null,
         removed_at = coalesce(a.removed_at, now())
   where a.order_item_id in (select i.id from order_items i where i.order_id = p_order_id);
  get diagnostics v_cleared = row_count;

  update orders set customer_id = p_to, email = v_email where id = p_order_id;

  insert into order_timeline (order_id, event_type, message, metadata)
  values (
    p_order_id, 'customer_moved',
    format('Moved to %s by %s: its Result was unlinked from the account it was linked to by mistake. %s points taken back from that account.',
           v_email, coalesce(nullif(btrim(p_staff), ''), 'Staff'), v_taken),
    jsonb_build_object('from_customer_id', p_account, 'to_customer_id', p_to, 'result_ids', to_jsonb(v_ids),
                       'points_taken', v_taken, 'points_short', v_short, 'answers_cleared', v_cleared)
  );

  return jsonb_build_object(
    'status', 'unlinked',
    'order_number', v_order.order_number,
    'paid', v_order.paid_at is not null,
    'points_taken', v_taken,
    'points_short', v_short,
    'answers_cleared', v_cleared,
    'entries', v_entries
  );
end;
$$;

revoke execute on function public.unlink_result(jsonb, uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.unlink_result(jsonb, uuid, uuid, uuid, text, text) to service_role;

create or replace view public.points_milestone_progress with (security_invoker = true) as
select
  l.customer_id,
  greatest(coalesce(sum(l.points) filter (where l.kind = 'earn' or (l.kind = 'clawback' and named.id is null)), 0), 0)::integer as earned,
  (count(*) filter (where l.kind = 'milestone_bonus'))::integer as granted
from points_ledger l
left join points_ledger named
  on l.kind = 'clawback' and named.kind = 'pillow_named' and l.refund_id = 'unlink:' || named.id::text
group by l.customer_id;

revoke all on public.points_milestone_progress from anon, authenticated;
