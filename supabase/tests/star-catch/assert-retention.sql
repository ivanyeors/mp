-- What Star catch keeps (20261221100000_star_catch.sql; ADR 0071): open
-- rounds until a day past their deadline, guest rounds 30 days, a Customer's
-- rounds 35 days and then only their best eligible one; deleting a Customer
-- deletes their rounds, block and hidden flag. Run by
-- scripts/check-star-catch-sql.sh on a throwaway database, rolled back;
-- prints one line, `star catch retention ok`.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

create function pg_temp.fin(p_customer uuid, p_guest text, p_score integer, p_at timestamptz,
                            p_eligible boolean default true, p_sim integer default 1)
returns uuid language sql as $$
  insert into star_catch_runs (customer_id, guest_key_hash, sim_version, field, seed, started_at, deadline_at,
                               status, finished_at, taps, taps_sha256, score, stats, eligible, flags)
  values (p_customer, p_guest, p_sim, 'wide', 7, p_at - interval '61 seconds', p_at + interval '60 seconds',
          'finished', p_at, '[]', encode(sha256(convert_to('[]', 'UTF8')), 'hex'), p_score,
          jsonb_build_object('score', p_score), p_eligible, case when p_eligible then 0 else 1 end)
  returning id;
$$;

do $$
declare
  a uuid; z uuid;
  g text := encode(sha256('guest-r'::bytea), 'hex');
  dead uuid; alive uuid; g29 uuid; g31 uuid; best uuid; beaten uuid; flagged uuid; recent uuid; v2best uuid;
  tie_first uuid; tie_later uuid; w uuid;
  same timestamptz := now() - interval '45 days';
begin
  insert into customers (email, first_name, last_name) values ('a@sc.test', 'Ivan', 'Yeo') returning id into a;
  insert into customers (email, first_name, last_name) values ('z@sc.test', 'Zoe', 'Lim') returning id into z;

  insert into star_catch_runs (guest_key_hash, sim_version, field, seed, started_at, deadline_at)
  values (g, 1, 'wide', 1, now() - interval '2 days', now() - interval '25 hours') returning id into dead;
  insert into star_catch_runs (guest_key_hash, sim_version, field, seed, started_at, deadline_at)
  values (g, 1, 'wide', 1, now() - interval '1 day', now() - interval '23 hours') returning id into alive;
  g29 := pg_temp.fin(null, g, 100, now() - interval '29 days');
  g31 := pg_temp.fin(null, g, 100, now() - interval '31 days');
  best := pg_temp.fin(a, null, 900, now() - interval '50 days');
  beaten := pg_temp.fin(a, null, 400, now() - interval '40 days');
  flagged := pg_temp.fin(a, null, 9999, now() - interval '40 days', false);
  recent := pg_temp.fin(a, null, 100, now() - interval '3 days');
  v2best := pg_temp.fin(a, null, 50, now() - interval '40 days', true, 2);
  tie_first := pg_temp.fin(z, null, 500, now() - interval '45 days');
  tie_later := pg_temp.fin(z, null, 500, now() - interval '40 days');
  insert into customers (email, first_name, last_name) values ('w@sc.test', 'Wei', 'Ng') returning id into w;
  perform pg_temp.fin(w, null, 700, same);
  perform pg_temp.fin(w, null, 700, same);

  perform star_catch_sweep();
  assert not exists (select 1 from star_catch_runs where id = dead), 'an open round a day past its deadline goes';
  assert exists (select 1 from star_catch_runs where id = alive), 'one 23 hours past it stays';
  assert exists (select 1 from star_catch_runs where id = g29), 'a guest round 29 days old stays';
  assert not exists (select 1 from star_catch_runs where id = g31), 'a guest round 31 days old goes';
  assert exists (select 1 from star_catch_runs where id = best), 'the Customer''s best stays, however old';
  assert not exists (select 1 from star_catch_runs where id = beaten), 'an old round that was beaten goes';
  assert not exists (select 1 from star_catch_runs where id = flagged), 'an old flagged round goes';
  assert exists (select 1 from star_catch_runs where id = recent), 'a round from the last 35 days stays';
  assert exists (select 1 from star_catch_runs where id = v2best), 'the best of another sim version stays';
  assert exists (select 1 from star_catch_runs where id = tie_first) and not exists (select 1 from star_catch_runs where id = tie_later),
    'of two equal totals the earlier one is the best';
  assert (select count(*) from star_catch_runs where customer_id = w) = 1, 'of two equal rounds at the same moment exactly one stays';
  perform star_catch_sweep();
  assert (select count(*) from star_catch_runs where customer_id = a) = 3, 'a second sweep changes nothing';
  assert (select count(*) from star_catch_runs where customer_id = w) = 1, 'and it stays';

  insert into star_catch_blocks (customer_id) values (a);
  insert into star_catch_hidden (customer_id) values (a);
  delete from customers where id = a;
  assert not exists (select 1 from star_catch_runs where customer_id = a), 'deleting a Customer deletes their rounds';
  assert not exists (select 1 from star_catch_blocks where customer_id = a), 'their block';
  assert not exists (select 1 from star_catch_hidden where customer_id = a), 'and their hidden flag';
end $$;

rollback;
select 'star catch retention ok';
