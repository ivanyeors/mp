-- A Sleeper is only ever tied to its own Customer's order lines, links and
-- fittings, and a unit must exist on the line.
begin;

do $$
declare
  jamie     constant uuid := 'c0000000-0000-4000-8000-000000000001';
  ben       constant uuid := 'c0000000-0000-4000-8000-000000000002';
  jamie_mum uuid := (select id from public.customer_sleepers where customer_id = jamie);
  ben_mum   uuid := (select id from public.customer_sleepers where customer_id = ben);
  ben_line  constant uuid := '00000000-0000-4000-8000-0000000d0007';
  refused   boolean;
begin
  refused := false;
  begin
    insert into public.order_item_sleepers (order_item_id, unit, sleeper_id, answered_by)
    values ('00000000-0000-4000-8000-0000000d0009', 1, jamie_mum, 'staff')
    on conflict (order_item_id, unit) do update set sleeper_id = excluded.sleeper_id;
  exception when check_violation then refused := true;
  end;
  assert refused, 'Jamie''s Sleeper cannot be tied to Ben''s order line';

  refused := false;
  begin
    update public.order_item_sleepers set sleeper_id = jamie_mum where order_item_id = ben_line;
  exception when check_violation then refused := true;
  end;
  assert refused, 'nor moved onto it';

  refused := false;
  begin
    insert into public.order_item_sleepers (order_item_id, unit, sleeper_id, answered_by)
    values ('00000000-0000-4000-8000-0000000d0008', 1, jamie_mum, 'staff');
  exception when check_violation then refused := true;
  end;
  assert refused, 'nor tied to a guest''s order line';

  refused := false;
  begin
    insert into public.order_item_sleepers (order_item_id, unit, sleeper_id, answered_by)
    values ('00000000-0000-4000-8000-0000000d0004', 2, null, 'customer');
  exception when check_violation then refused := true;
  end;
  assert refused, 'a line of one has no unit 2';

  refused := false;
  begin
    insert into public.customer_pillows (customer_id, sleeper_id, pillow_size) values (ben, jamie_mum, 'M');
  exception when foreign_key_violation then refused := true;
  end;
  assert refused, 'a Staff link for Ben cannot name Jamie''s Sleeper';

  refused := false;
  begin
    update public.customer_fittings set sleeper_id = ben_mum where customer_id = jamie;
  exception when foreign_key_violation then refused := true;
  end;
  assert refused, 'Jamie''s fitting cannot be assigned to Ben''s Sleeper';

  refused := false;
  begin
    update public.customer_sleepers set customer_id = ben where id = jamie_mum;
  exception when check_violation then refused := true;
  end;
  assert refused, 'a Sleeper stays with its Customer';

  refused := false;
  begin
    update public.orders set customer_id = jamie where id = '00000000-0000-4000-8000-0000000a0003';
  exception when check_violation then refused := true;
  end;
  assert refused, 'an order with a unit tied to a Sleeper keeps its Customer';

  insert into public.order_item_sleepers (order_item_id, unit, sleeper_id, answered_by)
  values ('00000000-0000-4000-8000-0000000d0004', 1, jamie_mum, 'customer');
  update public.customer_fittings set sleeper_id = jamie_mum where customer_id = jamie;
  update public.orders set customer_id = ben where id = '00000000-0000-4000-8000-0000000a0002';
  assert true, 'the Customer''s own Sleeper ties; an order with no Sleeper on it may change Customer';
end $$;

rollback;
