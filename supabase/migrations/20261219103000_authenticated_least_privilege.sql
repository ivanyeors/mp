-- Signed-in users (the `authenticated` role: customers and Staff) keep only
-- the table permissions a session-client path uses.
-- 20261216130000_anon_least_privilege.sql did the same for anon.
--
-- What a database built from these migrations held before this one (checked
-- 2026-12-19 on a throwaway Postgres with Supabase's default privileges,
-- scripts/check-rls-open-policies-sql.sh):
--   * No policy with a bare `true` let anon or authenticated write.
--     20260902000000 and 20261003033500 had already scoped every "Service
--     role full access" policy to service_role. RLS refused every
--     cross-customer read and write tried: another customer's row, email,
--     orders and addresses, auth_user_id, an order's status, a coupon, a
--     review's approval.
--   * But authenticated still held INSERT, UPDATE, DELETE, TRUNCATE,
--     REFERENCES and TRIGGER on 69 tables and 4 views, from Supabase's
--     default grants on new tables. Only RLS stood in the way, so one wrong
--     policy would open a table, and RLS never checks TRUNCATE.
--   * customers_data (made in the dashboard) has a read policy named "Allow
--     users to view their own data". The repo's stand-in gives it `using
--     (true)`. Its live definition is not in the migrations.
--
-- Session-client paths (lib/supabase/ssr-server.ts, browser.ts, client.ts),
-- checked 2026-12-19:
--   * writes: only app/[lang]/account/addresses/actions.ts, which inserts,
--     updates and deletes the customer's own customer_addresses through the
--     "Customers ... own addresses" policies;
--   * reads: customers.id, orders and order_items (own rows; /account,
--     /account/orders, /account/addresses), and the Costings, Inventory,
--     Configure and Analytics pages, which read items, item_prices,
--     pillow_products, bom_lines, bolster_bom_lines, product_prices,
--     bolster_length_config, bom_templates, bom_template_lines and
--     inventory_balances through the "Staff read" policies.
-- Every other read and write is server code using the service role, which
-- bypasses RLS and keeps its grants. SELECT is not touched here: the column
-- grants on customers and orders (20261020101000), the "Staff read" and
-- "Customers read own" policies, and the public catalog reads all stay.
--
-- Idempotent. No table is dropped or truncated, and no row is changed.

-- ---------------------------------------------------------------------
-- 1. A policy that lets anon or authenticated write with a bare `true`
--    becomes a service-role policy, whatever it is called. A database built
--    from these migrations has none. This catches any made outside them.
-- ---------------------------------------------------------------------
do $$
declare
  p record;
begin
  for p in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
      and roles && array['public', 'anon', 'authenticated']::name[]
      and (qual = 'true' or with_check = 'true')
  loop
    execute format('alter policy %I on public.%I to service_role', p.policyname, p.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2. customers_data: where "Allow users to view their own data" reads
--    `true`, it is narrowed to the user's own rows, as its name says. Where
--    it already reads something else, it is left alone. No code reads this
--    table.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'customers_data'
      and policyname = 'Allow users to view their own data'
      and qual = 'true'
  ) then
    alter policy "Allow users to view their own data" on public.customers_data
      using (user_id = (select auth.uid()));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. No write permissions for anon or authenticated on any table or view
--    in public, apart from the customer's own addresses.
--    Revoking at table level also clears column grants of the same kind;
--    no column-level write grant to these roles exists.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and c.relname <> 'customer_addresses'
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on table public.%I from anon, authenticated',
      t
    );
  end loop;
end $$;

revoke truncate, references, trigger on table public.customer_addresses from anon, authenticated;
revoke insert, update, delete on table public.customer_addresses from anon;

-- ---------------------------------------------------------------------
-- 4. A new table no longer starts with write permissions for
--    authenticated. Migrations run as postgres. A table the customer's own
--    session writes grants that write itself, next to its own-row policy.
-- ---------------------------------------------------------------------
alter default privileges for role postgres in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from authenticated;
