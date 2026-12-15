-- One Staff link per Customer and Sleeper: the buyer's and a Sleeper's live
-- side by side, and a link is replaced only by one for the same person. A
-- Sleeper with a unit tied cannot be deleted; deleting the Customer takes the
-- Sleepers, their answers and links with it.
begin;

do $$
declare
  jamie constant uuid := 'c0000000-0000-4000-8000-000000000001';
  mum   uuid := (select id from public.customer_sleepers where customer_id = jamie);
  kid   uuid;
  refused boolean;
begin
  insert into public.customer_pillows (customer_id, sleeper_id, pillow_size, filling_template_id)
  values (jamie, mum, 'S', null);
  assert (select count(*) from public.customer_pillows where customer_id = jamie) = 2, 'the buyer''s link and Mum''s';

  insert into public.customer_pillows (customer_id, sleeper_id, pillow_size)
  values (jamie, null, 'XL')
  on conflict (customer_id, sleeper_id) do update set pillow_size = excluded.pillow_size;
  assert (select pillow_size from public.customer_pillows where customer_id = jamie and sleeper_id is null) = 'XL',
    'linking the buyer again replaces the buyer''s link';
  assert (select pillow_size from public.customer_pillows where customer_id = jamie and sleeper_id = mum) = 'S',
    'and leaves Mum''s';

  insert into public.customer_pillows (customer_id, sleeper_id, pillow_size)
  values (jamie, mum, 'M')
  on conflict (customer_id, sleeper_id) do update set pillow_size = excluded.pillow_size;
  assert (select pillow_size from public.customer_pillows where customer_id = jamie and sleeper_id is null) = 'XL',
    'linking Mum again leaves the buyer''s';
  assert (select count(*) from public.customer_pillows where customer_id = jamie) = 2, 'still two links';

  refused := false;
  begin
    insert into public.customer_pillows (customer_id, sleeper_id, pillow_size) values (jamie, null, 'S');
  exception when unique_violation then refused := true;
  end;
  assert refused, 'two buyer''s links for one Customer are refused';

  refused := false;
  begin
    insert into public.customer_sleepers (customer_id, name, created_by) values (jamie, 'MUM', 'staff');
  exception when unique_violation then refused := true;
  end;
  assert refused, '"MUM" is the same name as "Mum"';
  refused := false;
  begin
    insert into public.customer_sleepers (customer_id, name, created_by) values (jamie, '  ', 'staff');
  exception when check_violation then refused := true;
  end;
  assert refused, 'an empty name is refused';
  refused := false;
  begin
    insert into public.customer_sleepers (customer_id, name, created_by) values (jamie, repeat('a', 81), 'staff');
  exception when check_violation then refused := true;
  end;
  assert refused, 'a name over 80 characters is refused';

  refused := false;
  begin
    delete from public.customer_sleepers where id = mum;
  exception when foreign_key_violation then refused := true;
  end;
  assert refused, 'a Sleeper with a unit tied to it cannot be deleted';

  insert into public.customer_sleepers (customer_id, name, created_by) values (jamie, 'Kid', 'staff') returning id into kid;
  insert into public.customer_pillows (customer_id, sleeper_id, pillow_size) values (jamie, kid, 'XS');
  update public.customer_fittings set sleeper_id = kid where customer_id = jamie;
  insert into public.customer_fittings (id, customer_id, source, batch_id, source_key, matched_by, head_to_back_in)
  values ('00000000-0000-4000-8000-0000000f0002', jamie, 'staff', null, null, null, -2);
  assert (select sleeper_id is null from public.customer_fittings where id = '00000000-0000-4000-8000-0000000f0002'),
    'a Staff-recorded Fitting record starts as the buyer''s';
  update public.customer_fittings set sleeper_id = kid where id = '00000000-0000-4000-8000-0000000f0002';
  delete from public.customer_sleepers where id = kid;
  assert (select sleeper_id is null from public.customer_fittings where id = '00000000-0000-4000-8000-0000000f0002'),
    'a Staff-recorded Fitting record of a deleted Sleeper goes back to the buyer';
  assert (select count(*) from public.customer_pillows where customer_id = jamie) = 2, 'a deleted Sleeper''s link goes';
  assert (select sleeper_id is null and customer_id = jamie from public.customer_fittings where id = '00000000-0000-4000-8000-0000000f0001'),
    'its fitting goes back to the buyer, still the Customer''s';

  delete from public.customers where id = jamie;
  assert not exists (select 1 from public.customer_sleepers where customer_id = jamie), 'the Customer''s Sleepers go with them';
  assert not exists (select 1 from public.order_item_sleepers where sleeper_id = mum), 'and the units tied to them';
  assert (select count(*) from public.order_item_sleepers where order_item_id = '00000000-0000-4000-8000-0000000d0001') = 1,
    'a "for me" answer on the order stays';
end $$;

rollback;
