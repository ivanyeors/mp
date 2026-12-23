-- Run after each pass. :fee is the home visit fee expected to be stored.
select set_config('home_visit_test.fee', :'fee', false);
do $$
begin
  assert (select msrp = current_setting('home_visit_test.fee')::numeric and cost_price is null and currency = 'SGD'
            from service_prices where key = 'home_visit'),
    format('home_visit is stored at %s SGD with no cost', current_setting('home_visit_test.fee'));
  assert (select count(*) = 4 from service_prices), 'four services';
  assert not exists (
    select * from home_visit_test.before except select * from service_prices
  ), 'the other services keep their prices';

  begin
    insert into service_prices (key, msrp) values ('doorstep', 25);
    raise exception 'an unknown service key was accepted';
  exception when check_violation then null;
  end;
  begin
    update service_prices set msrp = -1 where key = 'home_visit';
    raise exception 'a negative fee was accepted';
  exception when check_violation then null;
  end;

  assert not has_table_privilege('anon', 'public.service_prices', 'select'), 'anon still reads no service price';
end $$;
