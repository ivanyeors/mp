-- Policies made outside the migrations, as a live project can hold them:
-- Studio's "Enable insert for authenticated users only" template, and a
-- catch-all made in the dashboard. Applied just before
-- 20261219103000_authenticated_least_privilege.sql, whose first section must
-- scope both to service_role. Every policy of this shape the migrations made
-- themselves is already scoped by then (20260902000000, 20261003033500), so
-- without these that section would have nothing to do.
--
-- customer_addresses is the one table where authenticated keeps INSERT, so
-- left alone the first lets customer A add an address to customer B. The
-- second, on orders, lets anyone signed in read every order.
create policy "Enable insert for authenticated users only" on public.customer_addresses
  for insert to authenticated with check (true);
create policy "Enable all for everyone" on public.orders
  for all to public using (true) with check (true);
