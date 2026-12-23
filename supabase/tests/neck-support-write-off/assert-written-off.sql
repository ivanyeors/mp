-- Run after each pass: the second must leave exactly what the first did.
do $$
declare
  got text;
  t   text;
begin
  select string_agg(format('%s:%s', item_id, quantity_signed), ' ' order by item_id) into got
    from public.inventory_transactions where id not in (select id from write_off_test.before_ledger);
  assert got = '900061:-1 900062:-92 900063:-96 900066:-10 900070:-5 900071:3',
    format('one row per neck support that was not at zero, for the opposite of its on hand (got %s)', got);
  assert not exists (
    select 1 from public.inventory_transactions
     where id not in (select id from write_off_test.before_ledger)
       and (reason <> 'adjustment' or metadata is distinct from '{"reason": "neck_supports_not_counted"}'::jsonb)
  ), 'every new row is an adjustment with the write-off reason and nothing else';
  assert not exists (select * from write_off_test.before_ledger except select * from public.inventory_transactions),
    'no ledger row from before changed';

  assert (select count(*) = 7 and bool_and(on_hand = 0) from public.inventory_balances where item_id between 900061 and 900073),
    'every neck support that ever had stock reads 0 in inventory_balances';
  assert (select stock_available from public.variant_stock where sku = 'CNS-M') = 0, 'and its shop Variant reads 0 in variant_stock';

  select string_agg(format('%s:%s', item_id, on_hand), ' ' order by item_id) into got
    from public.inventory_balances where item_id between 900080 and 900084;
  assert got = '900080:40 900081:25 900082:17 900083:9 900084:6',
    format('fillings, the Ear Comfort Pad and other Items keep their on hand (got %s)', got);

  foreach t in array array['filling_template_placements', 'result_filling_placements', 'customer_pillows', 'order_items'] loop
    assert (select n > 0 from write_off_test.before_tables where name = t), format('%s has rows to compare', t);
  end loop;
  select string_agg(name, ', ') into got from (
    select * from write_off_test.tables() except select * from write_off_test.before_tables) changed;
  assert got is null, format('no other table changed: count and checksum (changed: %s)', got);
end $$;
