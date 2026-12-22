-- made_of_item_id (ADR 0075): on both pillow Placement tables, null on every
-- row from before it, naming a real Item, with one partial index each; the
-- bolster tables do not have it.
begin;

do $$
declare
  t       text;
  n       int;
  refused boolean;
begin
  foreach t in array array['filling_template_placements', 'result_filling_placements'] loop
    assert exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = t and column_name = 'made_of_item_id'
         and data_type = 'bigint' and is_nullable = 'YES' and column_default is null
    ), format('%s.made_of_item_id is a nullable bigint with no default', t);

    execute format('select count(*) from public.%I where item_id in (900060, 900062)', t) into n;
    assert n = 2, format('%s still holds its 2 rows (got %s)', t, n);
    execute format('select count(*) from public.%I where made_of_item_id is not null', t) into n;
    assert n = 0, format('every existing row of %s reads null (got %s not null)', t, n);

    select count(*) into n from pg_constraint
     where conrelid = ('public.' || t)::regclass and contype = 'f' and confrelid = 'public.items'::regclass
       and pg_get_constraintdef(oid) like 'FOREIGN KEY (made_of_item_id)%';
    assert n = 1, format('%s has one made_of foreign key to items after two runs (got %s)', t, n);
    select count(*) into n from pg_indexes
     where schemaname = 'public' and tablename = t
       and indexdef like '%(made_of_item_id) WHERE (made_of_item_id IS NOT NULL)';
    assert n = 1, format('%s has one partial made_of index after two runs (got %s)', t, n);

    execute format('update public.%I set made_of_item_id = 900060 where item_id = 900062', t);
    get diagnostics n = row_count;
    assert n = 1, format('%s takes a choice', t);
    refused := false;
    begin
      execute format('update public.%I set made_of_item_id = 999999 where item_id = 900062', t);
    exception when foreign_key_violation then refused := true;
    end;
    assert refused, format('%s refuses an Item that does not exist', t);
  end loop;

  assert not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name like '%bolster%' and column_name = 'made_of_item_id'
  ), 'no bolster table has it';
end $$;

rollback;
