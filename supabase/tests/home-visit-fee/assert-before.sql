-- The database the new code meets before the migration: the save route tells
-- Staff to have it applied when it sees this SQLSTATE and constraint name.
do $$
declare
  refused_by text;
begin
  assert not exists (select 1 from service_prices where key = 'home_visit'), 'no home_visit row yet';
  begin
    insert into service_prices (key, msrp) values ('home_visit', 25);
  exception when check_violation then
    get stacked diagnostics refused_by = constraint_name;
  end;
  assert refused_by is not distinct from 'service_prices_key_check',
    format('home_visit is refused by service_prices_key_check (got %s)', refused_by);
end $$;

-- Prices the owner has changed, which the migration must leave alone.
update service_prices set msrp = 61, cost_price = 7 where key = 'measurement_premium';
create schema home_visit_test;
create table home_visit_test.before as select * from service_prices;
