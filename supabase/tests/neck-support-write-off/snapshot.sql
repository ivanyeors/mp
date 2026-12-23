-- Everything the write-off must leave alone, as it is now: the row count and a
-- checksum of every public table but the ledger, the ledger's rows, and on hand
-- per Item. Kept in its own schema for the assertions to compare with.
create schema write_off_test;
create function write_off_test.tables() returns table (name text, n bigint, sum text) language plpgsql as $$
begin
  for name in select tablename from pg_tables where schemaname = 'public' and tablename <> 'inventory_transactions' order by 1 loop
    execute format('select count(*), md5(coalesce(string_agg(t::text, chr(10) order by t::text), '''')) from public.%I t', name) into n, sum;
    return next;
  end loop;
end $$;
create table write_off_test.before_tables as select * from write_off_test.tables();
create table write_off_test.before_ledger as select * from public.inventory_transactions;
create table write_off_test.before_on_hand as select * from public.inventory_balances;
