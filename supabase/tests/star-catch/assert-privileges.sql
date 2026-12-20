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
  assert n = 13, 'thirteen star_catch_ functions, found ' || n;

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

select 'star catch privileges ok';
