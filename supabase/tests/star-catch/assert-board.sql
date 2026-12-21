-- The Star catch leaderboard (20261221100000_star_catch.sql; ADR 0071 (e)):
-- each listed Customer's best eligible round, this week or of all time, who
-- is left off, where a total would stand, the viewer's own best, the result
-- screen's standing, and the name. Run by scripts/check-star-catch-sql.sh on
-- a throwaway database, rolled back; prints one line, `star catch board ok`.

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
  a uuid; b uuid; c uuid; d uuid; e uuid; f uuid; h uuid; k uuid; s uuid; x uuid; bl uuid; z2 uuid; viewer uuid;
  i integer;
  gx text := encode(sha256('guest-x'::bytea), 'hex');
  monday timestamptz := date_trunc('week', now() at time zone 'Asia/Singapore') at time zone 'Asia/Singapore';
  t0 timestamptz;
  a500 uuid; a300 uuid; aflag uuid; b500 uuid; f50 uuid; g700 uuid; h3000 uuid; d2000 uuid;
  r record;
  v1 integer[] := array[1];
begin
  t0 := greatest(monday + interval '1 minute', now() - interval '10 minutes');
  insert into customers (email, first_name, last_name) values ('a@sc.test', 'Ivan', 'Yeo') returning id into a;
  insert into customers (email, first_name, last_name) values ('b@sc.test', 'Mei', 'Tan') returning id into b;
  insert into customers (email, first_name, last_name) values ('c@sc.test', 'Ann', 'Lee') returning id into c;
  insert into customers (email, first_name, last_name) values ('d@sc.test', null, 'Nobody') returning id into d;
  insert into customers (email, first_name, last_name) values ('e@sc.test', 'e@sc.test', 'Mail') returning id into e;
  insert into customers (email, first_name, last_name) values ('f@sc.test', 'Zed', 'Quill') returning id into f;
  insert into customers (email, first_name, last_name) values ('h@sc.test', 'Hidden', 'One') returning id into h;
  insert into customers (email, first_name, last_name) values ('k@sc.test', 'Blocked', 'One') returning id into k;
  insert into customers (email, first_name, last_name) values ('s@sc.test', '   ', null) returning id into s;
  insert into customers (email, first_name, last_name) values ('bl@sc.test', '  ', 'Blank') returning id into bl;
  insert into customers (email, first_name, last_name) values ('z2@sc.test', null, null) returning id into z2;

  b500 := pg_temp.fin(b, null, 500, t0);
  a500 := pg_temp.fin(a, null, 500, t0 + interval '1 second');
  a300 := pg_temp.fin(a, null, 300, t0 + interval '2 seconds');
  aflag := pg_temp.fin(a, null, 4000, t0 + interval '3 seconds', false);
  perform pg_temp.fin(c, null, 900, monday - interval '1 second');
  perform pg_temp.fin(c, null, 100, monday);
  d2000 := pg_temp.fin(d, null, 2000, t0);
  perform pg_temp.fin(e, null, 2000, t0 + interval '5 seconds');
  f50 := pg_temp.fin(f, null, 50, t0);
  h3000 := pg_temp.fin(h, null, 3000, t0);
  perform pg_temp.fin(k, null, 2500, t0);
  perform pg_temp.fin(b, null, 5000, t0, true, 2);
  g700 := pg_temp.fin(null, gx, 700, t0);
  perform pg_temp.fin(bl, null, 2600, t0);
  insert into star_catch_hidden (customer_id) values (h);
  insert into star_catch_blocks (customer_id) values (k);

  -- ------------------------------------------------------------ all time
  assert (select array_agg(name order by rank) from star_catch_board(null, false, 20, v1))
         = array['Ann L.', 'Mei T.', 'Ivan Y.', 'Zed Q.'],
    'all time: best per Customer, equal totals by the earlier finish; a later worse round, a flagged one, '
    || 'another sim version, no first name, a blank first name, an email for a name, hidden and blocked are all absent';
  assert (select score from star_catch_board(null, false, 20, v1) where name = 'Ivan Y.') = 500, 'Ivan''s best is 500';
  assert (select bool_and(players = 4) from star_catch_board(null, false, 20, v1)), 'players counts everyone ranked';
  assert (select array_agg(name order by rank) from star_catch_board(null, false, 20, array[1, 2]))
         = array['Mei T.', 'Ann L.', 'Ivan Y.', 'Zed Q.'], 'with sim version 2 on the board, Mei''s 5,000 counts';

  -- ------------------------------------------------------------ this week
  assert (select array_agg(name || ':' || score order by rank) from star_catch_board(null, true, 20, v1))
         = array['Mei T.:500', 'Ivan Y.:500', 'Ann L.:100', 'Zed Q.:50'],
    'the week starts Monday 00:00 in Singapore: Sunday 23:59:59 is out, Monday 00:00:00 is in';

  -- ------------------------------------------------------------ the viewer beyond the limit
  select array_agg(rank::integer order by rank) as ranks, array_agg(is_viewer order by rank) as you into r
    from star_catch_board(f, false, 1, v1);
  assert r.ranks = array[1, 3, 4] and r.you = array[false, false, true],
    'the top row, the row above the viewer and the viewer''s own';

  -- ------------------------------------------------------------ where a total would stand
  assert star_catch_place(500, false, v1) = 4, 'an equal total stands after its holders';
  assert star_catch_place(501, false, v1) = 2, 'above 500, under 900';
  assert star_catch_place(0, true, v1) = 5, 'last this week';

  -- ------------------------------------------------------------ the viewer's own best
  assert (select best from star_catch_viewer(null, gx, v1)) = 700, 'a guest''s best';
  assert (select best from star_catch_viewer(d, null, v1)) = 2000 and (select shown_as from star_catch_viewer(d, null, v1)) is null,
    'a nameless Customer''s best, and no name';
  assert (select best from star_catch_viewer(a, null, v1)) = 4000, 'a flagged round is still their own best';
  assert (select shown_as from star_catch_viewer(a, null, v1)) = 'Ivan Y.', 'shown as';
  assert (select best from star_catch_viewer(null, null, v1)) is null, 'nobody has no best';

  -- ------------------------------------------------------------ the result screen's standing
  select * into r from star_catch_standing(a500, a, null, v1);
  assert r.score = 500 and r.stats = '{"score": 500}' and r.best_before is null, 'Ivan''s first round: no best before';
  assert r.week_best = 500, 'his best this week';
  assert r.on_board and r.week_rank = 2 and r.above_name = 'Mei T.' and r.above_score = 500, 'second this week, under Mei';
  assert r.shown_as = 'Ivan Y.', 'shown as Ivan Y.';
  select * into r from star_catch_standing(a300, a, null, v1);
  assert r.best_before = 500 and r.week_rank = 2, 'a later, worse round: the best before it is 500';
  assert r.week_best = 500, 'and the owner''s best this week is still 500';
  select * into r from star_catch_standing(b500, b, null, v1);
  assert r.week_rank = 1 and r.above_name is null and r.above_score is null, 'first: nobody above';
  select * into r from star_catch_standing(aflag, a, null, v1);
  assert r.score = 4000 and not r.on_board and r.week_rank is null and r.above_name is null and r.shown_as = 'Ivan Y.',
    'a flagged round is answered with no place';
  assert r.best_before = 500, 'and the best before it';
  select * into r from star_catch_standing(h3000, h, null, v1);
  assert not r.on_board and r.week_rank is null and r.shown_as = 'Hidden O.', 'hidden: no place';
  select * into r from star_catch_standing(d2000, d, null, v1);
  assert not r.on_board and r.shown_as is null, 'nameless: not on the board';
  select * into r from star_catch_standing(g700, null, gx, v1);
  assert not r.on_board and r.shown_as is null and r.week_rank is null and r.week_best is null, 'a guest is not on the board';
  assert r.would_week = 1 and r.would_all = 2, 'and would stand 1st this week, 2nd of all time';
  assert (select count(*) from star_catch_standing(a500, b, null, v1)) = 0, 'no row for someone else''s round';
  assert (select count(*) from star_catch_standing(g700, null, null, v1)) = 0, 'no row for nobody';
  x := (select s2.run_id from star_catch_start(a, null, 'wide', 1, 128000) s2);
  assert (select count(*) from star_catch_standing(x, a, null, v1)) = 0, 'no row for an open round';

  -- ------------------------------------------------------------ hiding
  assert star_catch_set_hidden(h, false) = false, 'Hidden comes back';
  assert (select name from star_catch_board(null, false, 20, v1) where rank = 1) = 'Hidden O.', 'and is first';
  assert star_catch_set_hidden(h, true) and star_catch_set_hidden(h, true), 'hiding twice is fine';
  assert (select count(*) from star_catch_board(null, false, 20, v1) where name = 'Hidden O.') = 0, 'and gone again';
  assert (select hidden from star_catch_viewer(h, null, v1)), 'the viewer line says Hidden is hidden';
  assert star_catch_set_hidden(a, true);
  assert (select count(*) from star_catch_board(a, true, 20, v1) where is_viewer) = 0, 'a hidden viewer has no row of their own';
  assert (select hidden from star_catch_viewer(a, null, v1)), 'and is told so';
  perform star_catch_set_hidden(a, false);
  assert not (select hidden from star_catch_viewer(a, null, v1)), 'shown again';
  assert not (select hidden from star_catch_viewer(null, gx, v1)), 'a guest is never hidden';
  assert not (select hidden from star_catch_viewer(null, null, v1)), 'nobody is not hidden';
  assert not (select hidden from star_catch_viewer(h, gx, v1)), 'two owners: not hidden';

  -- ------------------------------------------------------------ names
  assert star_catch_display_name('  Ivan  ', 'yeo') = 'Ivan Y.', 'trimmed, initial in capitals';
  assert star_catch_display_name(null, 'Yeo') is null, 'no first name';
  assert star_catch_display_name('   ', 'Yeo') is null, 'a blank first name';
  assert star_catch_display_name('ivan@x.test', 'Yeo') is null, 'an email is never shown';
  assert star_catch_display_name('Ivan', null) = 'Ivan' and star_catch_display_name('Ivan', '') = 'Ivan', 'no last name, no initial';
  assert star_catch_display_name('Ivan', 'a@b.c') = 'Ivan', 'an email for a last name, no initial';
  assert char_length(star_catch_display_name(repeat('x', 40), 'Yeo')) <= 19, '16 characters and an initial at most';
  assert star_catch_display_name('伟明', '陈') = '伟明 陈.', 'any script';
  assert star_catch_display_name('Iv' || chr(10) || 'an', 'Yeo') = 'Iv an Y.', 'a newline is a space';
  assert star_catch_display_name(U&'\200D', 'Yeo') is null, 'a zero-width joiner alone is no name';
  assert star_catch_display_name(U&'Na\200Ddia', null) = U&'Na\200Ddia', 'a zero-width joiner inside is kept';
  assert star_catch_display_name(U&'Na\200Bdia', null) = 'Nadia', 'a zero-width space inside is dropped';
  assert star_catch_display_name(U&'\202EAna', null) = 'Ana', 'a right-to-left override is dropped';
  assert star_catch_display_name(U&'\00AD\061C\180E\200B\200C\200E\200F\202A\202B\202C\202D\2060\2066\2069\FEFF', 'X') is null,
    'a name made only of format characters is no name';
  assert star_catch_display_name(U&'a\FF20b.com', 'Yeo') is null, 'a fullwidth at sign is an email';
  assert star_catch_display_name(U&'a\FE6Bb.com', 'Yeo') is null, 'a small at sign is an email';
  assert star_catch_display_name('Ivan', U&'\202Eyeo') = 'Ivan Y.', 'the initial skips format characters too';

  -- ------------------------------------------------------------ the name step
  assert star_catch_set_name(d, 'Nadia', 'Rahman') = 'Nadia N.', 'an empty first name is filled; a real last name is kept';
  assert star_catch_set_name(e, 'Eve', 'Ong') = 'Eve M.', 'an email for a first name is replaced';
  assert star_catch_set_name(s, 'Sam', 'Lim') = 'Sam L.', 'blank first and no last: both filled';
  assert star_catch_set_name(a, 'Mallory', 'Evil') = 'Ivan Y.', 'a real name is never changed';
  assert (select first_name from customers where id = a) = 'Ivan', 'Ivan is still Ivan';
  begin
    perform star_catch_set_name(f, '', 'Quill');
    assert false, 'an empty name is refused';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_set_name(f, repeat('x', 31), 'Quill');
    assert false, '31 characters are refused';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_set_name(f, 'Zed', repeat('q', 31));
    assert false, 'a last name of 31 characters is refused';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_set_name(z2, U&'\200D\200B', 'Quill');
    assert false, 'a first name of only format characters is refused';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_set_name(z2, 'kai@x.test', 'Quill');
    assert false, 'a first name the board would not show is refused';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_set_hidden(a, null);
    assert false, 'hidden must be true or false';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform star_catch_set_hidden(null, true);
    assert false, 'hiding needs a Customer';
  exception when invalid_parameter_value then null;
  end;
  assert star_catch_set_name(z2, '  Kai  ', '') = 'Kai', 'an empty last name is fine';
  assert (select last_name from customers where id = z2) is null, 'and leaves last_name as it was';
  assert star_catch_set_name(z2, 'Other', 'Tan') = 'Kai T.', 'a real first name stays; an empty last name is filled later';
  assert star_catch_set_name(bl, repeat('y', 30), repeat('z', 30)) = repeat('y', 16) || ' B.', '30 characters each is allowed';
  assert (select first_name from customers where id = bl) = repeat('y', 30), 'and stored whole';
  update customers set first_name = '  ' where id = bl;
  assert (select array_agg(name order by rank) from star_catch_board(null, false, 20, v1))
         = array['Nadia N.', 'Eve M.', 'Ann L.', 'Mei T.', 'Ivan Y.', 'Zed Q.'], 'named, they are listed';

  -- ------------------------------------------------------------ at most 100 rows
  for i in 1..105 loop
    insert into customers (email, first_name, last_name) values ('p' || i || '@sc.test', 'P' || i, 'Many') returning id into x;
    perform pg_temp.fin(x, null, 100000 - i, t0);
    if i = 103 then viewer := x; end if;
  end loop;
  select count(*) as n, count(distinct rank) as ranks, max(rank) as top, bool_or(rank = 101) as has101,
         array_agg(rank::integer order by rank) filter (where rank > 100) as tail,
         array_agg(rank::integer) filter (where is_viewer) as you, max(players) as players into r
    from star_catch_board(viewer, false, 500, v1);
  assert r.n = 102 and r.ranks = 102, 'asked for 500: the top 100, the row above the viewer and the viewer, once each';
  assert r.tail = array[102, 103] and not r.has101 and r.you = array[103], 'rank 102 above the viewer at 103, and no 101';
  assert r.players = 111, 'players counts all 111 ranked';
  assert (select count(*) from star_catch_board(null, false, 500, v1)) = 100, 'with no viewer, 100';
  assert (select count(*) from star_catch_board(null, false, 10000, v1)) = 100, 'asked for 10,000 rows: 100';
  assert (select count(*) from star_catch_board(null, false, -5, v1)) = 1, 'a negative limit is one row';
end $$;

-- Staff and approved partners are not Customers: a listed Customer who becomes one leaves every board,
-- place and standing, and comes back when that ends. Pending and rejected applicants stay.
do $$
declare
  u uuid := gen_random_uuid();
  w uuid; other uuid; run uuid; r record;
  v1 integer[] := array[1];
  monday timestamptz := date_trunc('week', now() at time zone 'Asia/Singapore') at time zone 'Asia/Singapore';
  t0 timestamptz := greatest(date_trunc('week', now() at time zone 'Asia/Singapore') at time zone 'Asia/Singapore'
                             + interval '1 minute', now() - interval '10 minutes');
  listed boolean;
begin
  delete from star_catch_runs;
  delete from star_catch_hidden;
  delete from star_catch_blocks;
  insert into customers (email, first_name, last_name, auth_user_id) values ('w@sc.test', 'Wen', 'Ho', u) returning id into w;
  insert into customers (email, first_name, last_name, auth_user_id) values ('o@sc.test', 'Olu', 'Ade', gen_random_uuid())
    returning id into other;
  run := pg_temp.fin(w, null, 9000, t0);
  perform pg_temp.fin(other, null, 5000, t0);

  create temp table cases (label text, admin_active boolean, partner_status text, gone boolean) on commit drop;
  insert into cases values
    ('nothing', null, null, false), ('active Staff', true, null, true), ('inactive Staff', false, null, false),
    ('approved partner', null, 'approved', true), ('pending partner', null, 'pending', false),
    ('rejected partner', null, 'rejected', false);
  for r in select * from cases loop
    delete from admin_users; delete from partner_users;
    if r.admin_active is not null then insert into admin_users (auth_user_id, email, is_active) values (u, 'w@sc.test', r.admin_active); end if;
    if r.partner_status is not null then
      insert into partner_users (auth_user_id, email, application_status) values (u, 'w@sc.test', r.partner_status);
    end if;
    listed := not r.gone;
    assert exists (select 1 from star_catch_board(null, true, 20, v1) where name = 'Wen H.') = listed, r.label || ': this week';
    assert exists (select 1 from star_catch_board(null, false, 20, v1) where name = 'Wen H.') = listed, r.label || ': all time';
    assert exists (select 1 from star_catch_board(w, false, 20, v1) where is_viewer) = listed, r.label || ': their own row';
    assert (select max(players) from star_catch_board(null, false, 20, v1)) = 2 - r.gone::integer, r.label || ': players';
    assert star_catch_place(8000, true, v1) = 2 - r.gone::integer, r.label || ': places count them or not';
    assert (select week_rank from star_catch_standing(
              (select id from star_catch_runs where customer_id = other), other, null, v1)) = 2 - r.gone::integer,
      r.label || ': the rank of the Customer below';
    assert (select above_name from star_catch_standing(
              (select id from star_catch_runs where customer_id = other), other, null, v1)) is not distinct from
           case when r.gone then null else 'Wen H.' end, r.label || ': the rival line';
    select * into r from star_catch_standing(run, w, null, v1);
    assert r.on_board = listed and (r.week_rank is not null) = listed, 'their own standing';
  end loop;
  delete from admin_users; delete from partner_users;

  -- an approved partner matched by email or by a verified backup email, as loadPartnerRow matches them
  insert into partner_users (auth_user_id, email, application_status, backup_email, backup_email_verified)
    values (gen_random_uuid(), 'p@x.test', 'approved', 'W@SC.test ', true);
  assert not exists (select 1 from star_catch_board(null, false, 20, v1) where name = 'Wen H.'),
    'a verified backup email of an approved partner takes the Customer off the board';
  assert not (select on_board from star_catch_standing(run, w, null, v1)), 'and out of their own standing';
  update partner_users set backup_email_verified = false;
  assert exists (select 1 from star_catch_board(null, false, 20, v1) where name = 'Wen H.'), 'an unverified backup email does not';
  update partner_users set application_status = 'pending', backup_email_verified = true;
  assert exists (select 1 from star_catch_board(null, false, 20, v1) where name = 'Wen H.'), 'a pending applicant stays';
  update partner_users set application_status = 'approved', backup_email = null, email = ' w@SC.TEST', auth_user_id = null;
  assert not exists (select 1 from star_catch_board(null, false, 20, v1) where name = 'Wen H.'), 'the partner email, any case';
  delete from partner_users;
  update customers set auth_user_id = null where id = w;
  insert into admin_users (auth_user_id, email, is_active) values (null, 'w@sc.test', true);
  assert exists (select 1 from star_catch_board(null, false, 20, v1) where name = 'Wen H.'),
    'a Customer with no sign-in is not Staff by email alone';

  -- ------------------------------------------------------------ cleaning: no-break spaces, Hangul fillers, initials
  assert star_catch_display_name(U&'\00A0\2007\202F', 'X') is null, 'no-break spaces alone are no name';
  assert star_catch_display_name(U&'Iv\00A0an', U&'\202FYeo') = 'Iv an Y.', 'a no-break space is a space';
  assert star_catch_display_name(U&'\3164', 'X') is null and star_catch_display_name(U&'\115F\1160\FFA0', 'X') is null,
    'Hangul fillers alone are no name';
  begin
    perform star_catch_set_name(w, U&'\3164', '');
    assert false, 'a first name of a Hangul filler is refused';
  exception when invalid_parameter_value then null;
  end;
  assert star_catch_display_name('Zoë', 'ångström') = 'Zoë Å.', 'a non-ASCII lowercase initial in capitals';
  assert star_catch_display_name('Ivan', 'ölund') = 'Ivan Ö.', 'and another';

  -- ------------------------------------------------------------ joiners inside a name are kept
  delete from admin_users;
  assert star_catch_clean_name(U&'\0DC1\0DCA\200D\0DBB\0DD3') = U&'\0DC1\0DCA\200D\0DBB\0DD3', 'Sinhala keeps its joiner';
  assert star_catch_clean_name(U&'\0639\0644\06CC\200C\0631\0636\0627') = U&'\0639\0644\06CC\200C\0631\0636\0627',
    'Persian keeps its non-joiner';
  assert star_catch_clean_name(U&'\0C30\0C3E\0C2E\0C4D\200C') = U&'\0C30\0C3E\0C2E\0C4D\200C', 'Telugu keeps a final non-joiner';
  assert star_catch_clean_name(U&'\200DAna') = 'Ana', 'a leading joiner goes';
  assert star_catch_clean_name(U&'An\200D\200Da') = U&'An\200Da', 'a doubled joiner is one';
  assert star_catch_clean_name(U&'Ana \200DLee') = 'Ana Lee', 'a joiner after a space goes';
  assert star_catch_display_name(U&'\200D\200C\3164\00A0\200B', 'X') is null, 'only joiners, fillers and blanks: no name';
  update customers set first_name = null, last_name = null where id = w;
  assert star_catch_set_name(w, U&'\0DB4\0DCA\200D\0DBB\0DC3\0DCF\0DAF\0DCA', 'Silva')
         = U&'\0DB4\0DCA\200D\0DBB\0DC3\0DCF\0DAF\0DCA S.', 'Sinhala, saved and shown';
  assert (select first_name from customers where id = w) = U&'\0DB4\0DCA\200D\0DBB\0DC3\0DCF\0DAF\0DCA', 'stored with its joiner';
end $$;

rollback;
select 'star catch board ok';
