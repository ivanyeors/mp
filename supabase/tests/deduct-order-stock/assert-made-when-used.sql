-- An altered filling is made from its base when it is used (ADR 0076).
-- Each case sets the counts it names first. Runs as the role the app uses.
-- Throwaway local Postgres only.
create function pg_temp.expect(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception '%: got "%", want "%"', p_what, p_got, p_want;
  end if;
end $$;
create function pg_temp.set_counts(p_base int, p_home int, p_fold int, p_corner int) returns void language sql as $$
  insert into public.inventory_transactions (item_id, quantity_signed, reason)
  select w.id, w.want - coalesce(b.on_hand, 0), 'adjustment'
    from (values (900110, p_base), (900111, p_home), (900113, p_fold), (900114, p_corner)) w(id, want)
    left join public.inventory_balances b on b.item_id = w.id
   where w.want <> coalesce(b.on_hand, 0);
$$;
create function pg_temp.counts() returns text language sql as $$
  select string_agg(w.name || ' ' || trim_scale(coalesce(b.on_hand, 0)), ', ' order by w.id)
    from (values (900110, 'base'), (900111, 'home'), (900113, 'fold'), (900114, 'corner')) w(id, name)
    left join public.inventory_balances b on b.item_id = w.id;
$$;
create function pg_temp.wrote(p_order uuid) returns text language sql as $$
  select coalesce(string_agg(reason || ' ' || item_id || ' ' || trim_scale(quantity_signed), ', ' order by id), '-')
    from public.inventory_transactions where metadata->>'order_id' = p_order::text;
$$;
create function pg_temp.o(n int) returns uuid language sql as $$
  select ('de000000-0000-4000-8000-0000000000d' || n)::uuid;
$$;

-- Makes the function's last write fail, after the conversion went in.
create function public.mw_fail() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.inventory_transactions where reason = 'assemble') then
    raise exception 'the conversion was not written yet' using errcode = 'assert_failure';
  end if;
  raise exception 'connection reset';
end $$;
create trigger mw_fail before update on public.product_variants
  for each row when (old.sku = 'DC-A') execute function public.mw_fail();

set role service_role;
do $$
begin
  perform pg_temp.set_counts(10, 0, 2, 0);
  begin
    perform public.deduct_order_stock(pg_temp.o(1), '[{"item_id": 900111, "quantity_signed": -1}]',
      '[{"variant_id": "de000000-0000-4000-8000-0000000000a1", "quantity": 1}]');
    raise exception 'the failing write was not reached' using errcode = 'assert_failure';
  exception when raise_exception then null;
  end;
  perform pg_temp.expect('after a failed last write', pg_temp.wrote(pg_temp.o(1)) || '; ' || pg_temp.counts(),
    '-; base 10, home 0, fold 2, corner 0');
  perform pg_temp.expect('the claim after it',
    (select inventory_deducted_at::text from public.orders where id = pg_temp.o(1)), null);
end $$;
reset role;
drop trigger mw_fail on public.product_variants;
drop function public.mw_fail();

set role service_role;
do $$
declare
  one_home constant jsonb := '[{"item_id": 900111, "quantity_signed": -1, "metadata": {"result_id": "r1", "role": "filling"}}]';
begin
  -- None of its own: the one sold is made from the base. The retry of the
  -- failed call above, then the same Order delivered again.
  perform pg_temp.expect('1 of home', public.deduct_order_stock(pg_temp.o(1), one_home), 'deducted');
  for i in 1..2 loop
    perform pg_temp.expect('1 of home wrote', pg_temp.wrote(pg_temp.o(1)),
      'sale 900111 -1, assemble 900111 1, assemble 900110 -1');
    perform pg_temp.expect('counts after 1 of home', pg_temp.counts(), 'base 9, home 0, fold 2, corner 0');
    perform pg_temp.expect('delivered again', public.deduct_order_stock(pg_temp.o(1), one_home), 'already_deducted');
  end loop;
  perform pg_temp.expect('what the conversion rows say',
    (select jsonb_agg(metadata order by id)::text from public.inventory_transactions
      where reason = 'assemble' and metadata->>'order_id' = pg_temp.o(1)::text),
    jsonb_build_array(
      jsonb_build_object('order_id', pg_temp.o(1), 'made_when_used', true, 'converted_from_item_id', 900110),
      jsonb_build_object('order_id', pg_temp.o(1), 'made_when_used', true, 'converted_to_item_id', 900111))::text);

  -- Its own count first, then the base for the rest.
  perform pg_temp.set_counts(10, 0, 2, 0);
  perform public.deduct_order_stock(pg_temp.o(2), '[{"item_id": 900113, "quantity_signed": -3}]');
  perform pg_temp.expect('3 of fold with 2 on hand', pg_temp.wrote(pg_temp.o(2)) || '; ' || pg_temp.counts(),
    'sale 900113 -3, assemble 900113 1, assemble 900110 -1; base 9, home 0, fold 0, corner 0');

  -- Enough of its own: no conversion.
  perform pg_temp.set_counts(10, 0, 2, 0);
  perform public.deduct_order_stock(pg_temp.o(3), '[{"item_id": 900113, "quantity_signed": -1}]');
  perform pg_temp.expect('1 of fold with 2 on hand', pg_temp.wrote(pg_temp.o(3)) || '; ' || pg_temp.counts(),
    'sale 900113 -1; base 10, home 0, fold 1, corner 0');

  -- Below zero already: only what this Order took is made.
  perform pg_temp.set_counts(10, -4, 0, 0);
  perform public.deduct_order_stock(pg_temp.o(4), one_home);
  perform pg_temp.expect('1 of home at -4', pg_temp.wrote(pg_temp.o(4)) || '; ' || pg_temp.counts(),
    'sale 900111 -1, assemble 900111 1, assemble 900110 -1; base 9, home -4, fold 0, corner 0');

  -- Nothing of the base either: the sale still goes through.
  perform pg_temp.set_counts(0, 0, 0, 0);
  perform pg_temp.expect('1 of home, base at 0', public.deduct_order_stock(pg_temp.o(5), one_home), 'deducted');
  perform pg_temp.expect('it wrote', pg_temp.wrote(pg_temp.o(5)) || '; ' || pg_temp.counts(),
    'sale 900111 -1, assemble 900111 1, assemble 900110 -1; base -1, home 0, fold 0, corner 0');

  -- A Neck support made of home: its stock line is on home.
  perform pg_temp.set_counts(10, 0, 0, 0);
  perform public.deduct_order_stock(pg_temp.o(6),
    '[{"item_id": 900111, "quantity_signed": -1, "metadata": {"role": "filling", "made_into_item_id": 900115}}]');
  perform pg_temp.expect('a Neck support made of home', pg_temp.wrote(pg_temp.o(6)) || '; ' || pg_temp.counts(),
    'sale 900111 -1, assemble 900111 1, assemble 900110 -1; base 9, home 0, fold 0, corner 0');

  -- One filling on two lines is one conversion for both, two fillings of one
  -- base are one each, and the base's own sale and a cover convert nothing.
  perform pg_temp.set_counts(10, 1, 0, 0);
  perform public.deduct_order_stock(pg_temp.o(7), '[{"item_id": 900113, "quantity_signed": -2}, {"item_id": 900110, "quantity_signed": -3},
    {"item_id": 900111, "quantity_signed": -1}, {"item_id": 900116, "quantity_signed": -1}, {"item_id": 900111, "quantity_signed": -2}]');
  perform pg_temp.expect('a pillow of several', pg_temp.wrote(pg_temp.o(7)) || '; ' || pg_temp.counts(),
    'sale 900113 -2, sale 900110 -3, sale 900111 -1, sale 900116 -1, sale 900111 -2, '
    'assemble 900111 2, assemble 900110 -2, assemble 900113 2, assemble 900110 -2; base 3, home 0, fold 0, corner 0');
end $$;
reset role;
