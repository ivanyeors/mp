-- No policy lets anon or authenticated in with a bare `true`, apart from a
-- public read of the catalog tables listed here, and every table in public
-- has row level security on. Run as postgres.
do $$
declare
  public_read text[] := array[
    'partners_page',   -- the Our Partners page copy
    'product_images',  -- catalog
    'product_options', -- catalog
    'site_settings'    -- site-wide switches the storefront reads
  ];
  bad text;
begin
  select string_agg(format('%s: "%s" for %s to %s', tablename, policyname, cmd, roles::text), E'\n  '
                    order by tablename, policyname)
  into bad
  from pg_policies
  where schemaname = 'public'
    and roles && array['public', 'anon', 'authenticated']::name[]
    and (qual = 'true' or with_check = 'true')
    and not (cmd = 'SELECT' and tablename = any (public_read));
  if bad is not null then
    raise exception E'policies that let anon or authenticated in with a bare true (scope them to service_role):\n  %', bad;
  end if;

  select string_agg(c.relname, ', ' order by c.relname)
  into bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if bad is not null then
    raise exception 'tables in public with row level security off: %', bad;
  end if;
end $$;

-- The policies made outside the migrations (live-drift.sql) are still there,
-- now for the service role only.
do $$
begin
  assert (select roles from pg_policies
          where schemaname = 'public' and tablename = 'customer_addresses'
            and policyname = 'Enable insert for authenticated users only') = '{service_role}',
    'Studio''s insert template on customer_addresses is not scoped to service_role (or live-drift.sql did not run)';
  assert (select roles from pg_policies
          where schemaname = 'public' and tablename = 'orders'
            and policyname = 'Enable all for everyone') = '{service_role}',
    'the catch-all on orders is not scoped to service_role (or live-drift.sql did not run)';
end $$;

-- A SECURITY DEFINER function skips RLS for whoever calls it through
-- /rest/v1/rpc. anon may call none; authenticated only the three the
-- policies themselves call.
do $$
declare
  policy_helpers text[] := array['current_customer_id()', 'is_admin_user()', 'admin_has_permission(text)'];
  bad text;
begin
  select string_agg(format('%s can execute %s', r.role, p.oid::regprocedure), E'\n  ' order by 1)
  into bad
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join (values ('anon'), ('authenticated')) r(role)
  where n.nspname = 'public'
    and p.prosecdef
    and has_function_privilege(r.role, p.oid, 'execute')
    and not (r.role = 'authenticated' and p.oid::regprocedure::text = any (policy_helpers));
  if bad is not null then
    raise exception E'SECURITY DEFINER functions open to the client roles:\n  %', bad;
  end if;
end $$;

select 'ok: no bare-true policy for anon or authenticated beyond the public-read catalog; RLS on everywhere; no open SECURITY DEFINER function';
