-- A guest's Star catch rounds move to their Customer after sign-in
-- (20261221100000_star_catch.sql; ADR 0071 (e)): once, keeping when they were
-- played, for 30 days. Run by scripts/check-star-catch-sql.sh on a throwaway
-- database, rolled back; prints one line, `star catch claim ok`.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

create function pg_temp.fin(p_customer uuid, p_guest text, p_score integer, p_at timestamptz, p_flags integer default 0)
returns uuid language sql as $$
  insert into star_catch_runs (customer_id, guest_key_hash, sim_version, field, seed, started_at, deadline_at,
                               status, finished_at, taps, taps_sha256, score, stats, eligible, flags)
  values (p_customer, p_guest, 1, 'wide', 7, p_at - interval '61 seconds', p_at + interval '60 seconds',
          'finished', p_at, '[]', encode(sha256(convert_to('[]', 'UTF8')), 'hex'), p_score,
          jsonb_build_object('score', p_score), p_flags = 0, p_flags)
  returning id;
$$;

do $$
declare
  a uuid; b uuid; k uuid;
  g text := encode(sha256('guest-g'::bytea), 'hex');
  g2 text := encode(sha256('guest-g2'::bytea), 'hex');
  gk text := encode(sha256('guest-k'::bytea), 'hex');
  at1 timestamptz := now() - interval '3 days';
  r1 uuid; r2 uuid; old uuid; d29 uuid; flagged uuid; open1 uuid; other uuid; kr uuid; mon uuid;
  gs text := encode(sha256('guest-s'::bytea), 'hex');
  r record;
begin
  insert into customers (email, first_name, last_name) values ('a@sc.test', 'Ivan', 'Yeo') returning id into a;
  insert into customers (email, first_name, last_name) values ('b@sc.test', 'Mei', 'Tan') returning id into b;
  insert into customers (email, first_name, last_name) values ('k@sc.test', 'Blocked', 'One') returning id into k;
  insert into star_catch_blocks (customer_id) values (k);

  r1 := pg_temp.fin(null, g, 800, at1);
  r2 := pg_temp.fin(null, g, 1200, now() - interval '1 day');
  flagged := pg_temp.fin(null, g, 9000, now() - interval '2 days', 1);
  old := pg_temp.fin(null, g, 5000, now() - interval '31 days');
  d29 := pg_temp.fin(null, g, 600, now() - interval '29 days');
  open1 := (select s.run_id from star_catch_start(null, g, 'wide', 1, 128000) s);
  other := pg_temp.fin(null, g2, 300, now() - interval '1 day');

  select * into r from star_catch_claim(a, g);
  assert r.moved = 4, 'four finished rounds from the last 30 days move, one of them 29 days old';
  assert r.best_run_id = flagged, 'the best of them comes back (a flagged one is still its player''s best)';
  assert (select customer_id from star_catch_runs where id = r1) = a and (select guest_key_hash from star_catch_runs where id = r1) is null,
    'moved, and the guest key cleared';
  assert (select finished_at from star_catch_runs where id = r1) = at1, 'the time it was played is kept';
  assert (select claimed_at from star_catch_runs where id = r1) is not null, 'claimed_at is stamped';
  assert not (select eligible from star_catch_runs where id = flagged), 'a flagged round stays flagged';
  assert (select eligible from star_catch_runs where id = r2), 'a clean one stays eligible';
  assert not exists (select 1 from star_catch_runs where id = open1), 'an open round under the key is dropped';
  assert (select guest_key_hash from star_catch_runs where id = old) = g, 'a round over 30 days old stays where it was';
  assert (select customer_id from star_catch_runs where id = d29) = a, 'a round 29 days old moved';
  assert (select array_agg(name || ':' || score) from star_catch_board(null, false, 20, array[1])) = array['Ivan Y.:1200'],
    'the moved best eligible round is on the board';

  select * into r from star_catch_claim(a, g);
  assert r.moved = 0 and r.best_run_id is null, 'a second claim moves nothing';
  select * into r from star_catch_claim(b, g);
  assert r.moved = 0, 'another account cannot claim them again';
  assert (select customer_id from star_catch_runs where id = r2) = a, 'they stay with the first';
  select * into r from star_catch_claim(b, encode(sha256('nobody'::bytea), 'hex'));
  assert r.moved = 0, 'a key with no rounds moves nothing';
  assert (select guest_key_hash from star_catch_runs where id = other) = g2, 'another guest''s round is untouched';
  select * into r from star_catch_claim(null, g2);
  assert r.moved = 0, 'no Customer, nothing';
  select * into r from star_catch_claim(b, null);
  assert r.moved = 0, 'no key, nothing';

  kr := pg_temp.fin(null, gk, 700, now() - interval '1 hour');
  perform star_catch_claim(k, gk);
  assert not (select eligible from star_catch_runs where id = kr), 'a blocked Customer''s claimed rounds are never ranked';

  -- A guest round of 1,500 on Monday; signed in elsewhere, 2,000 on Tuesday; claimed on Wednesday.
  mon := pg_temp.fin(null, gs, 1500, now() - interval '2 days');
  perform pg_temp.fin(b, null, 2000, now() - interval '1 day');
  assert (select best_run_id from star_catch_claim(b, gs)) = mon, 'Monday''s round is claimed';
  select * into r from star_catch_standing(mon, b, null, array[1]);
  assert r.score = 1500 and r.best_before = 2000,
    'a claimed round counts from when it was claimed: the 2,000 was already theirs, so 1,500 is no new best';
end $$;

rollback;
select 'star catch claim ok';
