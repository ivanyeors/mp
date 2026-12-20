-- Star catch is server-only (20261221100000_star_catch.sql; ADR 0071 (b)):
-- RLS on with no policy on its three tables, nothing granted to anon or
-- authenticated, and every star_catch_ function for service_role alone.
-- Run by scripts/check-star-catch-sql.sh on a throwaway database; prints one
-- line, `star catch privileges ok`.

\set ON_ERROR_STOP 1
set client_min_messages = error;

do $$
declare
  t text;
  f regprocedure;
  p text;
  n integer := 0;
begin
  foreach t in array array['public.star_catch_runs', 'public.star_catch_blocks', 'public.star_catch_hidden'] loop
    assert (select relrowsecurity from pg_class where oid = t::regclass), t || ': RLS on';
    assert not exists (select 1 from pg_policy where polrelid = t::regclass), t || ': no policy';
    foreach p in array array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'] loop
      assert not has_table_privilege('anon', t, p), t || ': anon has no ' || p;
      assert not has_table_privilege('authenticated', t, p), t || ': authenticated has no ' || p;
    end loop;
  end loop;

  for f in select pr.oid::regprocedure from pg_proc pr
            where pr.pronamespace = 'public'::regnamespace and pr.proname like 'star\_catch\_%' loop
    n := n + 1;
    assert not has_function_privilege('public', f, 'execute'), f || ': not public';
    assert not has_function_privilege('anon', f, 'execute'), f || ': not anon';
    assert not has_function_privilege('authenticated', f, 'execute'), f || ': not authenticated';
    assert has_function_privilege('service_role', f, 'execute'), f || ': service_role';
  end loop;
  assert n = 14, 'fourteen star_catch_ functions, found ' || n;

  set local role authenticated;
  begin
    perform 1 from public.star_catch_runs;
    assert false, 'authenticated cannot read runs';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.star_catch_start(null, repeat('a', 64), 'wide', 1, 128000);
    assert false, 'authenticated cannot start a round';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- What a browser holding the anon key or a signed-in session would try: every star_catch_ function
-- called, and every statement on every table, as anon and as authenticated. Each is refused.
do $$
declare
  who text;
  t text;
  f record;
  stmt text;
  tried integer := 0;
begin
  foreach who in array array['anon', 'authenticated'] loop
    for f in select p.oid::regprocedure as sig, p.proname,
                    (select string_agg('null::' || format_type(a, null), ', ')
                       from unnest(p.proargtypes::oid[]) a) as args
               from pg_proc p
              where p.pronamespace = 'public'::regnamespace and p.proname like 'star\_catch\_%' loop
      stmt := format('select * from public.%I(%s)', f.proname, coalesce(f.args, ''));
      execute format('set local role %I', who);
      begin
        execute stmt;
        reset role;
        assert false, who || ' called ' || f.sig;
      exception when insufficient_privilege then reset role;
      end;
      tried := tried + 1;
    end loop;
    foreach t in array array['star_catch_runs', 'star_catch_blocks', 'star_catch_hidden'] loop
      foreach stmt in array array[
        format('select count(*) from public.%I', t),
        format('insert into public.%I default values', t),
        format('update public.%I set customer_id = customer_id', t),
        format('delete from public.%I', t),
        format('truncate public.%I', t)] loop
        execute format('set local role %I', who);
        begin
          execute stmt;
          reset role;
          assert false, who || ': ' || stmt;
        exception when insufficient_privilege then reset role;
        end;
        tried := tried + 1;
      end loop;
    end loop;
  end loop;
  assert tried = 2 * (14 + 15), 'every function and every statement tried as both roles, ' || tried;
end $$;

select 'star catch privileges ok';
