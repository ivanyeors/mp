-- ADR 0066: a customisation on a Staff device is paid at the counter. Pay or
-- Pay in-store makes an unpaid Order carrying the Result, and the Result waits
-- for it as 'awaiting_payment' with its order_id. The Order's settlement
-- (link payment or Mark as paid) moves it to 'captured'.
--
-- If that Order is cancelled (its link expired unpaid, or Staff cancelled it)
-- or deleted before it was paid, the Result is payable again: back to 'held'
-- with no order_id. Done here, in the same transaction as the cancel, because
-- several code paths cancel an Order and none of them may leave the Result
-- pointing at a dead Order.

alter table mp_config_responses drop constraint if exists mp_config_responses_status_check;
alter table mp_config_responses
  add constraint mp_config_responses_status_check
  check (
    status is null
    or status in ('held', 'assigned', 'accepted', 'declined', 'expired', 'captured', 'cancelled', 'awaiting_payment')
  );

create or replace function public.reopen_results_of_unpaid_order()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  dead_order uuid;
begin
  if tg_op = 'DELETE' then
    if old.paid_at is not null then
      return old;
    end if;
    dead_order := old.id;
  else
    if new.status is not distinct from old.status
       or new.status <> 'cancelled'
       or new.paid_at is not null then
      return new;
    end if;
    dead_order := new.id;
  end if;

  update mp_config_responses
     set status = 'held',
         order_id = null,
         final_amount = null
   where order_id = dead_order
     and status = 'awaiting_payment';

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_reopen_results_of_cancelled_order on public.orders;
create trigger trg_reopen_results_of_cancelled_order
after update of status on public.orders
for each row execute function public.reopen_results_of_unpaid_order();

drop trigger if exists trg_reopen_results_of_deleted_order on public.orders;
create trigger trg_reopen_results_of_deleted_order
before delete on public.orders
for each row execute function public.reopen_results_of_unpaid_order();

-- Self-collect at the counter (owner, 2026-12-16): decided when the Order is
-- made, from the stock on hand then, so settlement never re-derives it. True
-- only for a self-collect Order whose builds can be made now: paying it marks
-- it delivered at the paid time. A Pre-order self-collect stays false and is
-- marked delivered from the Order page when collected.
alter table orders
  add column if not exists hand_over_on_payment boolean not null default false;
grant select (hand_over_on_payment) on public.orders to authenticated;
