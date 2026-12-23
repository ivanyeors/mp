-- One Order's stock leaves once, whole or not at all. Runs as the role the
-- app uses. Throwaway local Postgres only.
create function pg_temp.state(p_order uuid) returns text language sql as $$
  select format('ledger %s, own counts %s, claimed %s',
    (select coalesce(string_agg(item_id || ':' || trim_scale(quantity_signed), ' ' order by id), '-')
       from public.inventory_transactions where metadata->>'order_id' = p_order::text),
    (select string_agg(stock_quantity::text, ' ' order by id) from public.product_variants
      where id::text like 'de000000-%'),
    (select inventory_deducted_at is not null from public.orders where id = p_order));
$$;
create function pg_temp.expect(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception '%: got "%", want "%"', p_what, p_got, p_want;
  end if;
end $$;

-- Makes the last write of the function fail, after the ledger rows went in.
create function public.dc_fail() returns trigger language plpgsql as $$
begin
  raise exception 'connection reset';
end $$;
create trigger dc_fail before update on public.product_variants
  for each row when (old.sku = 'DC-B') execute function public.dc_fail();

set role service_role;
do $$
declare
  o1 constant uuid := 'de000000-0000-4000-8000-0000000000b1';
  rows constant jsonb := '[{"item_id": 900101, "quantity_signed": -1, "metadata": {"customization_id": "c1"}}, {"item_id": 900102, "quantity_signed": -4}]';
  manual constant jsonb := '[{"variant_id": "de000000-0000-4000-8000-0000000000a1", "quantity": 1}, {"variant_id": "de000000-0000-4000-8000-0000000000a2", "quantity": 3}, {"variant_id": "de000000-0000-4000-8000-0000000000a1", "quantity": 1}]';
  nothing constant text := 'ledger -, own counts 10 10, claimed f';
begin
  -- Fails at the last write, twice: nothing is left behind.
  for i in 1..2 loop
    begin
      perform public.deduct_order_stock(o1, rows, manual);
      raise exception 'the failing write was not reached' using errcode = 'assert_failure';
    exception when raise_exception then null;
    end;
    perform pg_temp.expect('after a failed last write', pg_temp.state(o1), nothing);
  end loop;

  -- Fails at a ledger row (no such Item): nothing is left behind.
  begin
    perform public.deduct_order_stock(o1, rows || '[{"item_id": 999999999, "quantity_signed": -1}]', '[]');
    raise exception 'an unknown Item was accepted' using errcode = 'assert_failure';
  exception when foreign_key_violation then null;
  end;
  perform pg_temp.expect('after a failed ledger row', pg_temp.state(o1), nothing);
end $$;
reset role;
drop trigger dc_fail on public.product_variants;
drop function public.dc_fail();

set role service_role;
do $$
declare
  o1 constant uuid := 'de000000-0000-4000-8000-0000000000b1';
  o2 constant uuid := 'de000000-0000-4000-8000-0000000000b2';
  o3 constant uuid := 'de000000-0000-4000-8000-0000000000b3';
  rows constant jsonb := '[{"item_id": 900101, "quantity_signed": -1, "metadata": {"customization_id": "c1"}}, {"item_id": 900102, "quantity_signed": -4}]';
  manual constant jsonb := '[{"variant_id": "de000000-0000-4000-8000-0000000000a1", "quantity": 1}, {"variant_id": "de000000-0000-4000-8000-0000000000a2", "quantity": 3}, {"variant_id": "de000000-0000-4000-8000-0000000000a1", "quantity": 1}]';
  once constant text := 'ledger 900101:-1 900102:-4, own counts 8 7, claimed t';
begin
  -- The retry takes every line once; one Variant on two lines counts both.
  perform pg_temp.expect('the retry', public.deduct_order_stock(o1, rows, manual), 'deducted');
  perform pg_temp.expect('after the retry', pg_temp.state(o1), once);
  perform pg_temp.expect('a later delivery', public.deduct_order_stock(o1, rows, manual), 'already_deducted');
  perform pg_temp.expect('after a later delivery', pg_temp.state(o1), once);
  perform pg_temp.expect('the metadata kept',
    (select metadata::text from public.inventory_transactions where item_id = 900101 and metadata->>'order_id' = o1::text),
    jsonb_build_object('customization_id', 'c1', 'order_id', o1)::text);

  -- Sale rows but no claim: claimed, nothing more taken.
  insert into public.inventory_transactions (item_id, quantity_signed, reason, metadata)
  values (900101, -1, 'sale', jsonb_build_object('order_id', o2));
  perform pg_temp.expect('sold before the claim', public.deduct_order_stock(o2, rows, manual), 'already_deducted');
  perform pg_temp.expect('after it', pg_temp.state(o2), 'ledger 900101:-1, own counts 8 7, claimed t');

  -- Nothing to take (services only): claimed. More than there is: stops at 0.
  perform pg_temp.expect('services only', public.deduct_order_stock(o3), 'deducted');
  perform pg_temp.expect('oversold own count', public.deduct_order_stock('de000000-0000-4000-8000-0000000000b4', '[]',
    '[{"variant_id": "de000000-0000-4000-8000-0000000000a2", "quantity": 99}]'), 'deducted');
  perform pg_temp.expect('after it', pg_temp.state(o3), 'ledger -, own counts 8 0, claimed t');

  begin
    perform public.deduct_order_stock('de000000-0000-4000-8000-0000000000ff', rows, manual);
    raise exception 'an unknown Order was accepted' using errcode = 'assert_failure';
  exception when no_data_found then null;
  end;
end $$;
reset role;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_function_privilege(r, 'public.deduct_order_stock(uuid, jsonb, jsonb)', 'execute') then
      raise exception '% can call deduct_order_stock', r;
    end if;
  end loop;
end $$;
