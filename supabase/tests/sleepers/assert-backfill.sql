-- The backfill (ADR 0065): a paid pillow line's Pillow for answer becomes who
-- each unit is for. 'other' with a name ties to that Customer's Sleeper of that
-- name, made once without regard to case or spaces; 'self' is a row with no
-- Sleeper; no answer, an unpaid order, a bolster, a guest's order and a
-- returned unit get nothing.

do $$
declare
  jamie constant uuid := 'c0000000-0000-4000-8000-000000000001';
  ben   constant uuid := 'c0000000-0000-4000-8000-000000000002';
  mum   uuid;
  line  text;
begin
  assert (select count(*) from public.customer_sleepers where customer_id = jamie) = 1, 'Jamie has one Sleeper';
  select id into mum from public.customer_sleepers where customer_id = jamie and name = 'Mum';
  assert mum is not null, 'Jamie''s Sleeper is "Mum", trimmed';
  assert (select created_by from public.customer_sleepers where id = mum) = 'customer', 'made by the customer';

  assert (select count(*) from public.order_item_sleepers where order_item_id = '00000000-0000-4000-8000-0000000d0001' and sleeper_id is null) = 1,
    'for me: one unit with no Sleeper';
  assert (select array_agg(unit order by unit) from public.order_item_sleepers
           where order_item_id = '00000000-0000-4000-8000-0000000d0002' and sleeper_id = mum) = array[1, 2],
    'a line of two for Mum: both units';
  assert (select count(*) from public.order_item_sleepers where order_item_id = '00000000-0000-4000-8000-0000000d0003' and sleeper_id = mum) = 1,
    '"mum" on another line is the same Sleeper';
  foreach line in array array['d0004', 'd0005', 'd0006', 'd0008'] loop
    assert not exists (select 1 from public.order_item_sleepers where order_item_id = ('00000000-0000-4000-8000-0000000' || line)::uuid),
      format('line %s (no answer, a bolster, unpaid, a guest) gets nothing', line);
  end loop;
  assert not exists (select 1 from public.customer_sleepers where name in ('Kai', 'Guest kid', 'Robin', 'Jamie')),
    'no Sleeper from a line that gets nothing, or from "for me"';

  assert (select s.customer_id from public.order_item_sleepers a join public.customer_sleepers s on s.id = a.sleeper_id
           where a.order_item_id = '00000000-0000-4000-8000-0000000d0007') = ben,
    'Ben''s Mum is Ben''s own Sleeper';
  assert (select count(*) from public.customer_sleepers where customer_id = ben) = 1, 'Ben has one Sleeper';
  assert (select sleeper_id from public.order_item_sleepers where order_item_id = '00000000-0000-4000-8000-0000000d0009') is null,
    '"for me" with the name Mum ties to no Sleeper';

  assert not exists (select 1 from public.order_item_sleepers where answered_by <> 'result' or removed_at is not null),
    'every backfilled row is answered by the Result, not removed';
  assert not exists (select 1 from public.order_item_sleepers where order_item_id = '00000000-0000-4000-8000-0000000d0010'),
    'a fully returned line gets nothing';
  assert not exists (select 1 from public.customer_sleepers where name = 'Gran'),
    'and makes no Sleeper that owns nothing';
  assert (select array_agg(unit order by unit) from public.order_item_sleepers
           where order_item_id = '00000000-0000-4000-8000-0000000d0011' and sleeper_id = mum) = array[1],
    'a line of two with one returned answers unit 1 only';
  assert (select count(*) from public.order_item_sleepers) = 7, 'seven units answered in all';

  assert (select count(*) from public.customer_pillows where customer_id = jamie and sleeper_id is null) = 1,
    'the link from before is still the buyer''s';
end $$;
