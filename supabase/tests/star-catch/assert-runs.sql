-- Star catch runs (20261221100000_star_catch.sql; ADR 0071): starting, the
-- owner check, finishing once, a repeat, the deadline and the database clock.
-- Run by scripts/check-star-catch-sql.sh on a throwaway database, rolled back;
-- prints one line, `star catch runs ok`.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
declare
  a uuid; b uuid;
  ga text := encode(sha256('guest-a'::bytea), 'hex');
  gb text := encode(sha256('guest-b'::bytea), 'hex');
  r record;
  run1 uuid; run2 uuid; run3 uuid; run4 uuid; g1 uuid; late uuid; blk uuid; flg uuid;
  tl jsonb := '[1000, 400, 300, 2000, 800, 200, 59000, 100, 100]';
  other jsonb := '[1000, 400, 300]';
  n integer;
  bad text;
begin
  insert into customers (email, first_name, last_name) values ('a@sc.test', 'Ivan', 'Yeo') returning id into a;
  insert into customers (email, first_name, last_name) values ('b@sc.test', 'Mei', 'Tan') returning id into b;

  -- ------------------------------------------------------------ start
  select * into r from star_catch_start(a, null, 'wide', 1, 128000);
  assert r.reason = 'started' and r.run_id is not null, 'a Customer starts a round';
  assert r.seed between 0 and 4294967295, 'the seed is 32 bits';
  run1 := r.run_id;
  select * into r from star_catch_runs where id = run1;
  assert r.status = 'open' and r.field = 'wide' and r.sim_version = 1 and r.customer_id = a and r.guest_key_hash is null, 'an open row';
  assert r.deadline_at = r.started_at + interval '128 seconds', 'the deadline is the start plus 128 s on the database clock';
  run2 := (select s.run_id from star_catch_start(a, null, 'tall', 1, 128000) s);
  run3 := (select s.run_id from star_catch_start(a, null, 'wide', 1, 128000) s);
  assert (select s.reason from star_catch_start(a, null, 'wide', 1, 128000) s) = 'busy', 'a fourth open round is busy';
  assert (select count(*) from star_catch_runs where customer_id = a) = 3, 'busy wrote nothing';
  assert (select s.reason from star_catch_start(b, null, 'wide', 1, 128000) s) = 'started', 'another owner is not busy';
  update star_catch_runs set started_at = now() - interval '200 seconds', deadline_at = now() - interval '72 seconds' where id = run3;
  run4 := (select s.run_id from star_catch_start(a, null, 'wide', 1, 128000) s);
  assert run4 is not null, 'an open round past its deadline no longer counts';
  assert (select s.reason from star_catch_start(a, null, 'wide', 1, 128000) s) = 'busy', 'three again';

  update site_settings set value = 'false' where key = 'star_catch_enabled';
  assert (select s.reason from star_catch_start(b, null, 'wide', 1, 128000) s) = 'off', 'switched off';
  update site_settings set value = ' TRUE ' where key = 'star_catch_enabled';
  assert (select s.reason from star_catch_start(b, null, 'wide', 1, 128000) s) = 'started', 'the switch reads true in any case';
  delete from site_settings where key = 'star_catch_enabled';
  assert (select s.reason from star_catch_start(b, null, 'wide', 1, 128000) s) = 'off', 'no switch is off';
  insert into site_settings (key, value) values ('star_catch_enabled', 'true');

  begin
    perform star_catch_start(a, ga, 'wide', 1, 128000);
    assert false, 'two owners raise';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_start(null, null, 'wide', 1, 128000);
    assert false, 'no owner raises';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_start(a, null, 'wide', 1, 0);
    assert false, 'no deadline raises';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_start(b, null, 'square', 1, 128000);
    assert false, 'an unknown field is refused';
  exception when check_violation then null;
  end;

  -- ------------------------------------------------------------ whose round
  assert (select count(*) from star_catch_run(run1, a, null)) = 1, 'the owner sees their round';
  assert (select count(*) from star_catch_run(run1, b, null)) = 0, 'another Customer does not';
  assert (select count(*) from star_catch_run(run1, null, ga)) = 0, 'a guest does not';
  assert (select count(*) from star_catch_run(run1, null, null)) = 0, 'nobody does not';
  g1 := (select s.run_id from star_catch_start(null, ga, 'tall', 1, 128000) s);
  assert (select count(*) from star_catch_run(g1, null, ga)) = 1, 'a guest sees their round';
  assert (select count(*) from star_catch_run(g1, null, gb)) = 0, 'another guest does not';
  assert (select count(*) from star_catch_run(g1, a, null)) = 0, 'a Customer does not see a guest''s round';

  -- ------------------------------------------------------------ the database clock
  select * into r from star_catch_finish(run1, a, null, tl, 250, 120, '{"score": 120}', 0);
  assert r.reason = 'early', 'a tap ahead of the database clock';
  assert (select status from star_catch_runs where id = run1) = 'open', 'early wrote nothing';
  update star_catch_runs set started_at = now() - interval '58800 milliseconds' where id = run1;
  assert (select s.reason from star_catch_finish(run1, a, null, tl, 250, 120, '{"score": 120}', 0) s) = 'finished',
    'a tap within the 250 ms tolerance';
  select * into r from star_catch_runs where id = run1;
  assert r.status = 'finished' and r.score = 120 and r.stats = '{"score": 120}' and r.eligible and r.flags = 0, 'stored once';
  assert r.finished_at = now() and r.started_at = now() - interval '58800 milliseconds' and r.deadline_at = now() + interval '128 seconds',
    'the finish is stamped by the database clock and moves neither the start nor the deadline';
  assert r.taps_sha256 = encode(sha256(convert_to('[1000,400,300,2000,800,200,59000,100,100]', 'UTF8')), 'hex'),
    'the digest is the SHA-256 of the canonical tap list, as the action works it out';
  assert (select elapsed_ms from star_catch_run(run1, a, null)) between 58800 and 59800, 'elapsed on the database clock';

  -- ------------------------------------------------------------ once
  select * into r from star_catch_finish(run1, a, null, tl, 250, 999999, '{"score": 999999}', 0);
  assert r.reason = 'replayed' and r.score = 120 and r.stats = '{"score": 120}', 'the same taps get the stored result back';
  select * into r from star_catch_finish(run1, a, null, other, 250, 999999, '{"score": 999999}', 0);
  assert r.reason = 'gone' and r.score is null, 'other taps are refused';
  assert (select score from star_catch_runs where id = run1) = 120, 'and change nothing';
  assert (select s.reason from star_catch_finish(run1, b, null, tl, 250, 999999, '{}', 0) s) = 'gone',
    'another Customer cannot finish it';
  assert (select s.reason from star_catch_finish(run2, b, null, tl, 250, 999999, '{}', 0) s) = 'gone',
    'nor an open one';
  assert (select s.reason from star_catch_finish(run2, null, ga, other, 250, 999999, '{}', 0) s) = 'gone',
    'nor a guest';
  assert (select status from star_catch_runs where id = run2) = 'open', 'run 2 untouched';

  -- ------------------------------------------------------------ the deadline
  assert (select expired from star_catch_run(run3, a, null)), 'past the deadline reads expired';
  assert (select s.reason from star_catch_finish(run3, a, null, other, 250, 10, '{}', 0) s) = 'expired', 'expired';
  assert (select status from star_catch_runs where id = run3) = 'open', 'expired wrote nothing';

  -- ------------------------------------------------------------ guests
  update star_catch_runs set started_at = now() - interval '61 seconds' where id = g1;
  assert (select s.reason from star_catch_finish(g1, null, ga, other, 250, 10, '{"score": 10}', 0) s) = 'finished',
    'a guest finishes their own round';

  -- ------------------------------------------------------------ eligible
  flg := (select s.run_id from star_catch_start(b, null, 'wide', 1, 128000) s);
  update star_catch_runs set started_at = now() - interval '61 seconds' where id = flg;
  assert (select s.eligible from star_catch_finish(flg, b, null, other, 250, 10, '{}', 4) s) = false, 'a flag is never eligible';
  assert (select flags from star_catch_runs where id = flg) = 4, 'the flags are kept';
  insert into star_catch_blocks (customer_id, note) values (b, 'test');
  blk := (select s.run_id from star_catch_start(b, null, 'wide', 1, 128000) s);
  update star_catch_runs set started_at = now() - interval '61 seconds' where id = blk;
  assert (select s.eligible from star_catch_finish(blk, b, null, other, 250, 10, '{}', 0) s) = false, 'a blocked Customer is never eligible';

  -- ------------------------------------------------------------ a malformed finish
  late := (select s.run_id from star_catch_start(null, gb, 'wide', 1, 128000) s);
  begin
    perform star_catch_finish(late, null, gb, '[1, 2]', 250, 10, '{}', 0);
    assert false, 'taps not in threes raise';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_finish(late, null, gb, (select jsonb_agg(0) from generate_series(1, 1803)), 250, 10, '{}', 0);
    assert false, 'more than 1,800 numbers raise';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_finish(late, null, gb, '[]', 5000, 10, '{}', 0);
    assert false, 'a tolerance over a second raises';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_finish(late, null, gb, '[]', 250, -1, '{}', 0);
    assert false, 'a negative total raises';
  exception when invalid_parameter_value then null;
  end;
  foreach bad in array array['[1000, 400, 300.5]', '[1000, 400, 1.0]', '[1000, 400, 1e-3]', '[1000, 400, "300"]',
                             '[1000, 400, null]', '[1000, 400, true]', '[1000, 400, [300]]', '[1000, 400, {"x": 1}]',
                             '[1000, 400, 12345678901234567]'] loop
    begin
      perform star_catch_finish(late, null, gb, bad::jsonb, 250, 10, '{}', 0);
      assert false, 'a tap that is not a whole number is refused: ' || bad;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  assert (select status from star_catch_runs where id = late) = 'open', 'none of those wrote';

  -- ------------------------------------------------------------ the last tap is read from the taps
  update star_catch_runs set started_at = now() - interval '5 seconds' where id = late;
  assert (select s.reason from star_catch_finish(late, null, gb, '[1000, 400, 300, 5300, 10, 10]', 250, 10, '{}', 0) s) = 'early',
    'the time check reads the last tap of the list it stores';
  assert (select status from star_catch_runs where id = late) = 'open', 'early wrote nothing';

  -- ------------------------------------------------------------ exactly one owner
  assert (select s.reason from star_catch_finish(late, null, null, '[]', 250, 0, '{}', 0) s) = 'gone', 'finish with no owner';
  assert (select s.reason from star_catch_finish(late, null, ga, '[]', 250, 0, '{}', 0) s) = 'gone', 'finish as another guest';
  assert (select s.reason from star_catch_finish(late, a, gb, '[]', 250, 0, '{}', 0) s) = 'gone', 'finish with both owners given';
  assert (select status from star_catch_runs where id = late) = 'open', 'none of the three wrote';
  assert (select count(*) from star_catch_run(late, null, null)) = 0, 'run: no owner, no row';
  assert (select count(*) from star_catch_run(late, null, ga)) = 0, 'run: another guest, no row';
  assert (select count(*) from star_catch_run(late, a, gb)) = 0, 'run: both owners, no row';
  assert (select count(*) from star_catch_run(late, null, gb)) = 1, 'run: the owner alone, a row';
  assert (select count(*) from star_catch_standing(g1, null, null, array[1])) = 0, 'standing: no owner, no row';
  assert (select count(*) from star_catch_standing(g1, null, gb, array[1])) = 0, 'standing: another guest, no row';
  assert (select count(*) from star_catch_standing(g1, a, ga, array[1])) = 0, 'standing: both owners, no row';
  assert (select count(*) from star_catch_standing(g1, null, ga, array[1])) = 1, 'standing: the owner alone, a row';
  select * into r from star_catch_viewer(a, ga, array[1]);
  assert r.best is null and r.shown_as is null, 'viewer: both owners give nothing';
  assert (select count(*) from star_catch_viewer(null, null, array[1])) = 1, 'viewer: always one row';

  -- ------------------------------------------------------------ constraints
  begin
    insert into star_catch_runs (customer_id, sim_version, field, seed, deadline_at, status) values (a, 1, 'wide', 1, now(), 'finished');
    assert false, 'a half-finished row is refused';
  exception when check_violation then null;
  end;
  begin
    insert into star_catch_runs (customer_id, guest_key_hash, sim_version, field, seed, deadline_at) values (a, ga, 1, 'wide', 1, now());
    assert false, 'two owners are refused';
  exception when check_violation then null;
  end;
  begin
    insert into star_catch_runs (customer_id, sim_version, field, seed, deadline_at) values (a, 1, 'wide', 4294967296, now());
    assert false, 'a seed over 32 bits is refused';
  exception when check_violation then null;
  end;

  select count(*) into n from star_catch_runs x
   where x.status = 'finished' and encode(sha256(convert_to(replace(x.taps::text, ' ', ''), 'UTF8')), 'hex') <> x.taps_sha256;
  assert n = 0, 'every finished row: the digest is the digest of its taps';
end $$;

rollback;
select 'star catch runs ok';
