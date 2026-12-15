-- Staff-only, as customer_pillows: RLS on, no policy, nothing for the client roles.
do $$
declare
  t    text;
  role text;
begin
  foreach t in array array['public.customer_sleepers', 'public.order_item_sleepers', 'public.customer_pillows'] loop
    assert (select relrowsecurity from pg_class where oid = t::regclass), format('%s has RLS on', t);
    assert not exists (select 1 from pg_policies where schemaname || '.' || tablename = t), format('%s has no policy', t);
    foreach role in array array['anon', 'authenticated'] loop
      assert not has_table_privilege(role, t, 'select, insert, update, delete'), format('%s can touch %s', role, t);
    end loop;
  end loop;
  foreach t in array array['public.order_item_sleepers_check()', 'public.customer_sleepers_keep_customer()',
                           'public.orders_keep_sleeper_customer()', 'public.customers_clear_sleeper_answers()'] loop
    foreach role in array array['anon', 'authenticated'] loop
      assert not has_function_privilege(role, t, 'execute'), format('%s can execute %s', role, t);
    end loop;
  end loop;
end $$;
