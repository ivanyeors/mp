-- Archived Result (CONTEXT.md): Staff file a Result nobody needs to act on out of
-- the Results queue without deleting it. archived_at is when they did. Anything
-- that moves the Result (its status, a card hold, an Order) brings it back, so a
-- customer who returns to an archived Result is never filed away with it.

alter table public.mp_config_responses
  add column if not exists archived_at timestamptz;

create or replace function public.unarchive_moved_result()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status is distinct from old.status
     or new.payment_intent_id is distinct from old.payment_intent_id
     or new.order_id is distinct from old.order_id then
    new.archived_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_unarchive_moved_result on public.mp_config_responses;
create trigger trg_unarchive_moved_result
before update of status, payment_intent_id, order_id on public.mp_config_responses
for each row execute function public.unarchive_moved_result();
