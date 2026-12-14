-- Authorization hold (CONTEXT.md): card_authorized_at is when the customer's card
-- was authorised for a Result, stamped when its payment_intent_id is first set.
-- A hold used to be authorised the moment the Result was made, so created_at
-- stood in for it. With a Card request link the card can come days later, and
-- the hold's review and expiry clocks must run from the authorisation.
-- Null on older rows: readers fall back to created_at, as before.

alter table public.mp_config_responses
  add column if not exists card_authorized_at timestamptz;

create or replace function public.stamp_result_card_authorized()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.payment_intent_id is not null and old.payment_intent_id is null then
    new.card_authorized_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_stamp_result_card_authorized on public.mp_config_responses;
create trigger trg_stamp_result_card_authorized
before update on public.mp_config_responses
for each row execute procedure public.stamp_result_card_authorized();
