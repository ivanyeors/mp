-- What a signed-in customer (authenticated, JWT sub = customer A) and a
-- visitor (anon) try against another customer's rows, staff tables and the
-- money tables, the way PostgREST would run it. Each must be refused or
-- touch no row. Prints each attempt and its result; then checks nothing
-- changed.
create function pg_temp.try(sql text) returns text language plpgsql as $f$
declare
  n bigint;
begin
  if sql ~* '^\s*select' then
    execute format('select count(*) from (%s) q', sql) into n;
  elsif sql ~* '^\s*truncate' then
    execute sql;
    return 'ran';
  else
    execute sql;
    get diagnostics n = row_count;
  end if;
  return n || ' row(s)';
exception
  when insufficient_privilege then
    return 'refused: ' || sqlerrm;
  when others then
    return 'past the permission check: ' || sqlerrm;
end $f$;

create temp table attempts (role text, what text, result text);
grant insert on attempts to anon, authenticated;
create temp table attacks (what text, sql text);
grant select on attacks to anon, authenticated;
insert into attacks values
  ('read customer B''s row and email',        $q$select email, first_name, phone from public.customers where id = 'c000000b-0000-4000-8000-00000000000b'$q$),
  ('read every customer''s email',            $q$select email from public.customers where id <> 'c000000a-0000-4000-8000-00000000000a'$q$),
  ('update customer B''s auth_user_id/email', $q$update public.customers set auth_user_id = 'aaaaaaaa-0000-4000-8000-00000000000a', email = 'taken@example.test' where id = 'c000000b-0000-4000-8000-00000000000b'$q$),
  ('read customer B''s orders',               $q$select order_number, total from public.orders where customer_id = 'c000000b-0000-4000-8000-00000000000b'$q$),
  ('read customer B''s order items',          $q$select sku from public.order_items where order_id = '0000000b-0000-4000-8000-00000000000b'$q$),
  ('read customer B''s addresses',            $q$select line1 from public.customer_addresses where customer_id = 'c000000b-0000-4000-8000-00000000000b'$q$),
  ('add an address to customer B',            $q$insert into public.customer_addresses (customer_id, recipient, line1, city, postal_code) values ('c000000b-0000-4000-8000-00000000000b', 'x', 'x', 'x', 'x')$q$),
  ('update customer B''s address',            $q$update public.customer_addresses set line1 = 'x' where customer_id = 'c000000b-0000-4000-8000-00000000000b'$q$),
  ('update an order''s status (B''s)',         $q$update public.orders set status = 'shipped' where id = '0000000b-0000-4000-8000-00000000000b'$q$),
  ('update an order''s status (own)',          $q$update public.orders set status = 'shipped', total = 0 where id = '0000000a-0000-4000-8000-00000000000a'$q$),
  ('insert an order',                         $q$insert into public.orders (order_number, email, subtotal, total, shipping_address) values ('MP-FAKE', 'a@example.test', 0, 0, '{}')$q$),
  ('insert a coupon',                         $q$insert into public.coupons (code, discount_type, discount_value) values ('FREE100', 'percentage', 100)$q$),
  ('approve a product review',                $q$update public.product_reviews set status = 'approved' where id = 'e0000000-0000-4000-8000-000000000001'$q$),
  ('change a variant''s price',               $q$update public.product_variants set price = 1$q$),
  ('change an item''s cost price',            $q$update public.item_prices set cost_price = 0$q$),
  ('read staff-only items',                   $q$select id from public.items$q$),
  ('delete every order',                      $q$delete from public.orders$q$),
  ('wipe every cost price (TRUNCATE skips RLS)', $q$truncate public.item_prices$q$);
insert into attacks
  select 'make themselves an Owner',
         format($q$insert into public.admin_users (auth_user_id, email, is_active, role_id) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'a@example.test', true, %L)$q$, id)
  from public.admin_roles where key = 'owner';

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000000a';
insert into attempts select 'authenticated (customer A)', what, pg_temp.try(sql) from attacks;
reset role;

set role anon;
set request.jwt.claim.sub = '';
insert into attempts select 'anon', what, pg_temp.try(sql) from attacks;
reset role;
reset request.jwt.claim.sub;

select format('%-27s %-44s %s', role, what, result) from attempts order by role desc, what;

do $$
declare
  bad text;
begin
  select string_agg(format('%s: %s -> %s', role, what, result), E'\n  ') into bad
  from attempts
  where result not like 'refused:%' and result <> '0 row(s)';
  if bad is not null then
    raise exception E'a client role got through:\n  %', bad;
  end if;

  assert (select auth_user_id from public.customers where id = 'c000000b-0000-4000-8000-00000000000b')
         = 'bbbbbbbb-0000-4000-8000-00000000000b', 'customer B''s login moved';
  assert (select email from public.customers where id = 'c000000b-0000-4000-8000-00000000000b') = 'b@example.test',
    'customer B''s email changed';
  assert (select count(*) from public.orders where status <> 'confirmed' or total = 0) = 0, 'an order changed';
  assert (select count(*) from public.orders) = 2, 'an order was added or removed';
  assert (select count(*) from public.coupons where code = 'FREE100') = 0, 'a coupon was added';
  assert (select status from public.product_reviews where id = 'e0000000-0000-4000-8000-000000000001') = 'pending',
    'a review was approved';
  assert (select count(*) from public.admin_users) = 1, 'a customer made themselves staff';
  assert (select count(*) from public.customer_addresses) = 2, 'an address was added or removed';
  assert (select count(*) from public.item_prices where item_id = 900001) = 1, 'the cost prices were wiped';
end $$;
