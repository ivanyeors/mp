-- anon and authenticated hold no write permission on any table or view in
-- public, apart from the customer's own addresses
-- (app/[lang]/account/addresses/actions.ts, through the "Customers ... own
-- addresses" policies). Run as postgres.
do $$
declare
  bad text;
begin
  select string_agg(line, E'\n  ' order by line)
  into bad
  from (
    select format('%s: %s on %s', r.role, string_agg(p.priv, ', ' order by p.priv), c.relname) as line
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated')) r(role)
    cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p(priv)
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (
        has_table_privilege(r.role, c.oid, p.priv)
        or (p.priv in ('INSERT', 'UPDATE', 'REFERENCES') and has_any_column_privilege(r.role, c.oid, p.priv))
      )
      and not (r.role = 'authenticated' and c.relname = 'customer_addresses' and p.priv in ('INSERT', 'UPDATE', 'DELETE'))
    group by r.role, c.relname
  ) w;
  if bad is not null then
    raise exception E'client roles that can write (revoke it; the server writes with the service role):\n  %', bad;
  end if;
end $$;

-- Named, so that an allowance added above can never reach these: the
-- customer, order, money and review tables.
do $$
declare
  t text;
  r text;
begin
  foreach t in array array[
    'customers', 'customer_notes', 'customer_emails', 'customer_whatsapp', 'customer_consent_events',
    'orders', 'order_items', 'order_payments', 'order_payment_links', 'order_timeline', 'order_shipments',
    'coupons', 'points_ledger', 'carts', 'cart_items',
    'item_prices', 'product_prices', 'product_variants', 'service_prices', 'tax_rates', 'shipping_methods',
    'commissions', 'commission_schemes', 'partner_payouts', 'partner_payment_details',
    'rma_requests', 'rma_request_items', 'stripe_webhook_failures',
    'product_reviews', 'customer_google_reviews', 'customer_review_requests',
    'admin_users', 'admin_roles'
  ] loop
    assert to_regclass('public.' || t) is not null, format('public.%s no longer exists: update this list', t);
    foreach r in array array['anon', 'authenticated'] loop
      assert not has_table_privilege(r, 'public.' || t, 'insert, update, delete, truncate'),
        format('%s can write public.%s', r, t);
      assert not has_any_column_privilege(r, 'public.' || t, 'insert, update'),
        format('%s can write columns of public.%s', r, t);
    end loop;
  end loop;
end $$;

-- A table a later migration makes starts without write permissions for the
-- client roles.
begin;
create table public.rls_check_new_table (id int);
do $$
begin
  assert not has_table_privilege('authenticated', 'public.rls_check_new_table', 'insert, update, delete, truncate, references, trigger'),
    'a new table starts with write permissions for authenticated';
  assert not has_table_privilege('anon', 'public.rls_check_new_table', 'insert, update, delete, truncate, references, trigger'),
    'a new table starts with write permissions for anon';
end $$;
rollback;

select 'ok: anon and authenticated write nothing but the customer''s own addresses; a new table starts without write permissions';
