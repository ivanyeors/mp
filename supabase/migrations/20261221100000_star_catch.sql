-- Star catch: the hidden game on /explore (PRD-star-catch, ADR 0071; owner,
-- 2026-12-20). The server decides every total.
--
-- A round is one row of star_catch_runs: its owner, the seed the database
-- drew, the field, the sim version, and the start and deadline on the
-- database clock. The browser sends back only its taps; the server replays
-- them (lib/star-catch) and star_catch_finish() flips the row from open to
-- finished exactly once, keeping the taps and their SHA-256, so any total can
-- be worked out again from (sim version, seed, taps).
--
-- A run belongs to a Customer or to a guest key (the SHA-256 of the httpOnly
-- mp_sc_guest cookie), never both. Guest runs are kept 30 days, and after
-- sign-in star_catch_claim() moves the finished ones to the Customer once.
-- The leaderboard is a query over each Customer's best eligible run, never a
-- stored table: Customers with no usable first name, hidden Customers
-- (star_catch_hidden) and blocked Customers (star_catch_blocks) are not on it.
-- No IP address, user agent or name is stored with a run.
--
-- Stardust is not Points: nothing here reads or writes points_ledger.
-- Server-only: RLS on with no policy, nothing granted to anon or
-- authenticated, every function for service_role alone. Idempotent.

insert into public.site_settings (key, value) values ('star_catch_enabled', 'true') on conflict (key) do nothing;

create table if not exists public.star_catch_runs (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid null references public.customers(id) on delete cascade,
  guest_key_hash text null check (guest_key_hash ~ '^[0-9a-f]{64}$'),
  status         text not null default 'open' check (status in ('open', 'finished')),
  sim_version    integer not null check (sim_version > 0),
  field          text not null check (field in ('wide', 'tall')),
  seed           bigint not null check (seed between 0 and 4294967295),
  started_at     timestamptz not null default now(),
  deadline_at    timestamptz not null,
  finished_at    timestamptz null,
  taps           jsonb null check (taps is null or jsonb_typeof(taps) = 'array'),
  taps_sha256    text null check (taps_sha256 ~ '^[0-9a-f]{64}$'),
  score          integer null check (score >= 0),
  stats          jsonb null check (stats is null or jsonb_typeof(stats) = 'object'),
  eligible       boolean not null default true,
  flags          smallint not null default 0,
  claimed_at     timestamptz null,
  constraint star_catch_runs_owner check (num_nonnulls(customer_id, guest_key_hash) = 1),
  constraint star_catch_runs_result check (
    (status = 'open' and num_nonnulls(finished_at, taps, taps_sha256, score, stats) = 0)
    or (status = 'finished' and num_nulls(finished_at, taps, taps_sha256, score, stats) = 0))
);
create index if not exists star_catch_runs_best_idx on public.star_catch_runs (customer_id, score desc, finished_at)
  where status = 'finished' and eligible and customer_id is not null;
create index if not exists star_catch_runs_own_best_idx on public.star_catch_runs (customer_id, score desc)
  where status = 'finished' and customer_id is not null;
create index if not exists star_catch_runs_open_idx on public.star_catch_runs (customer_id) where status = 'open';
create index if not exists star_catch_runs_guest_idx on public.star_catch_runs (guest_key_hash) where guest_key_hash is not null;
alter table public.star_catch_runs enable row level security;
revoke all on public.star_catch_runs from anon, authenticated;

-- A Customer that Staff keep off the board (a rude name, a bot). Still scored, never ranked.
create table if not exists public.star_catch_blocks (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  note        text null,
  created_at  timestamptz not null default now()
);
alter table public.star_catch_blocks enable row level security;
revoke all on public.star_catch_blocks from anon, authenticated;

-- A Customer who hid themselves from the board. Removing the row brings them back.
create table if not exists public.star_catch_hidden (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.star_catch_hidden enable row level security;
revoke all on public.star_catch_hidden from anon, authenticated;

-- A name as typed, made safe to show: Unicode format characters (bidirectional overrides, soft hyphens,
-- zero-width spaces, the byte order mark) and the Hangul fillers removed, control characters, no-break
-- spaces and runs of spaces made one space, a zero-width joiner or non-joiner kept only right after a letter
-- or mark (never first, never after a space, never doubled), trimmed.
create or replace function public.star_catch_clean_name(p_name text)
returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(
           regexp_replace(
             regexp_replace(coalesce(p_name, ''),
                            '[\u00AD\u061C\u115F\u1160\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\u3164\uFEFF\uFFA0]', '', 'g'),
             '[[:cntrl:][:space:]\u00A0\u2007\u202F]+', ' ', 'g'),
           '^[\u200C\u200D]+', ''),
           '([ \u200C\u200D])[\u200C\u200D]+', '\1', 'g'));
$$;

drop function if exists public.star_catch_not_customer(uuid);

-- The name on the board: first name (16 characters at most) and last initial. Null without a usable
-- first name; anything with an at sign (also the fullwidth and small ones) is taken for an email.
create or replace function public.star_catch_display_name(p_first text, p_last text)
returns text language sql immutable set search_path = public as $$
  with c as (select star_catch_clean_name(p_first) as f, star_catch_clean_name(p_last) as l),
  n as (
    select case when c.f ~ '[@\uFF20\uFE6B]' then '' else btrim(left(c.f, 16)) end as f,
           case when c.l ~ '[@\uFF20\uFE6B]' then '' else upper(left(c.l, 1)) end as l from c)
  select case when n.f = '' then null else n.f || case when n.l = '' then '' else ' ' || n.l || '.' end end from n;
$$;

-- Rounds nobody can finish or claim any more: open ones a day past their deadline,
-- guest ones over 30 days old, and a Customer's over 35 days old that are not their best.
create or replace function public.star_catch_sweep()
returns void language sql volatile security definer set search_path = public as $$
  delete from star_catch_runs where status = 'open' and deadline_at < now() - interval '1 day';
  delete from star_catch_runs where customer_id is null and started_at < now() - interval '30 days';
  delete from star_catch_runs r
   where r.customer_id is not null and r.status = 'finished' and r.finished_at < now() - interval '35 days'
     and (not r.eligible or exists (
       select 1 from star_catch_runs b
        where b.customer_id = r.customer_id and b.status = 'finished' and b.eligible
          and b.sim_version = r.sim_version and b.id <> r.id
          and (b.score, r.finished_at, r.id) > (r.score, b.finished_at, b.id)));
$$;

-- reason: 'started', or why not: 'off' (the switch), 'busy' (three open rounds of this owner inside their deadline).
create or replace function public.star_catch_start(
  p_customer_id uuid, p_guest_key_hash text, p_field text, p_sim_version integer, p_deadline_ms integer)
returns table (run_id uuid, seed bigint, reason text)
language plpgsql volatile security definer set search_path = public as $$
declare
  v_id   uuid;
  v_seed bigint := ('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint;
begin
  if num_nonnulls(p_customer_id, p_guest_key_hash) <> 1 or p_deadline_ms is null
     or p_deadline_ms not between 1000 and 600000 then
    raise exception 'A round has one owner and a deadline' using errcode = 'invalid_parameter_value';
  end if;
  if coalesce((select lower(btrim(value)) from site_settings where key = 'star_catch_enabled'), 'false') <> 'true' then
    return query select null::uuid, null::bigint, 'off'::text; return;
  end if;
  perform pg_advisory_xact_lock(hashtext('star_catch:' || coalesce(p_customer_id::text, p_guest_key_hash)));
  if (select count(*) from star_catch_runs r
       where r.status = 'open' and r.deadline_at > now()
         and (r.customer_id = p_customer_id or r.guest_key_hash = p_guest_key_hash)) >= 3 then
    return query select null::uuid, null::bigint, 'busy'::text; return;
  end if;
  insert into star_catch_runs (customer_id, guest_key_hash, sim_version, field, seed, deadline_at)
  values (p_customer_id, p_guest_key_hash, p_sim_version, p_field, v_seed, now() + p_deadline_ms * interval '1 millisecond')
  returning id into v_id;
  if random() < 0.02 then perform star_catch_sweep(); end if;
  return query select v_id, v_seed, 'started'::text;
end;
$$;

-- What the server needs to replay a round, or its stored result. No row unless the caller, named by
-- exactly one of a Customer id and a guest key hash, owns it.
create or replace function public.star_catch_run(p_run_id uuid, p_customer_id uuid, p_guest_key_hash text)
returns table (status text, sim_version integer, field text, seed bigint, elapsed_ms bigint, expired boolean,
               taps_sha256 text, score integer, stats jsonb, eligible boolean)
language sql stable security definer set search_path = public as $$
  select r.status, r.sim_version, r.field, r.seed, floor(extract(epoch from (now() - r.started_at)) * 1000)::bigint,
         r.status = 'open' and now() > r.deadline_at, r.taps_sha256, r.score, r.stats, r.eligible
    from star_catch_runs r
   where r.id = p_run_id and num_nonnulls(p_customer_id, p_guest_key_hash) = 1
     and (r.customer_id = p_customer_id or r.guest_key_hash = p_guest_key_hash);
$$;

-- The one write of a result. The digest of the taps and the time of the last tap are worked out here,
-- from the taps themselves. reason: 'finished' (this call flipped the row), 'replayed' (already finished
-- with these same taps: the stored result comes back, nothing changes), or why not: 'gone' (no such round
-- for this one owner, or finished with other taps), 'expired' (past its deadline), 'early' (a tap ahead of
-- the database clock).
create or replace function public.star_catch_finish(
  p_run_id uuid, p_customer_id uuid, p_guest_key_hash text, p_taps jsonb,
  p_tolerance_ms integer, p_score integer, p_stats jsonb, p_flags integer)
returns table (reason text, score integer, stats jsonb, eligible boolean)
language plpgsql volatile security definer set search_path = public as $$
declare
  r        record;
  v_n      integer;
  v_last   numeric;
  v_digest text;
begin
  if p_taps is null or jsonb_typeof(p_taps) <> 'array' or jsonb_array_length(p_taps) % 3 <> 0
     or jsonb_array_length(p_taps) > 1800 or p_score is null or p_score < 0 or p_stats is null
     or p_tolerance_ms is null or p_tolerance_ms not between 0 and 1000
     or exists (select 1 from jsonb_array_elements(p_taps) e(v)
                 where jsonb_typeof(e.v) <> 'number' or e.v::text !~ '^-?[0-9]{1,16}$') then
    raise exception 'A finish carries a tap list of whole numbers, a total and the stats' using errcode = 'invalid_parameter_value';
  end if;
  v_n := jsonb_array_length(p_taps);
  v_last := case when v_n = 0 then 0 else (p_taps ->> (v_n - 3))::numeric end;
  v_digest := encode(sha256(convert_to(replace(p_taps::text, ' ', ''), 'UTF8')), 'hex');
  if num_nonnulls(p_customer_id, p_guest_key_hash) <> 1 then
    return query select 'gone'::text, null::integer, null::jsonb, null::boolean; return;
  end if;
  update star_catch_runs u
     set status = 'finished', finished_at = now(), taps = p_taps, taps_sha256 = v_digest,
         score = p_score, stats = p_stats, flags = coalesce(p_flags, 0),
         eligible = coalesce(p_flags, 0) = 0
                    and not exists (select 1 from star_catch_blocks b where b.customer_id = u.customer_id)
   where u.id = p_run_id and u.status = 'open'
     and (u.customer_id = p_customer_id or u.guest_key_hash = p_guest_key_hash)
     and now() <= u.deadline_at
     and v_last <= extract(epoch from (now() - u.started_at)) * 1000 + p_tolerance_ms
  returning u.score, u.stats, u.eligible into r;
  if found then
    return query select 'finished'::text, r.score, r.stats, r.eligible; return;
  end if;
  select u.status, u.taps_sha256, u.score, u.stats, u.eligible, now() > u.deadline_at as late into r
    from star_catch_runs u
   where u.id = p_run_id and (u.customer_id = p_customer_id or u.guest_key_hash = p_guest_key_hash);
  if not found or (r.status = 'finished' and r.taps_sha256 <> v_digest) then
    return query select 'gone'::text, null::integer, null::jsonb, null::boolean;
  elsif r.status = 'finished' then
    return query select 'replayed'::text, r.score, r.stats, r.eligible;
  else
    return query select case when r.late then 'expired' else 'early' end, null::integer, null::jsonb, null::boolean;
  end if;
end;
$$;

-- After sign-in: the finished rounds under a guest key (30 days at most) become the Customer's, once (the
-- key is cleared in the same update), keeping the time they were played. Open ones are dropped. Returns
-- how many moved and the best of them.
create or replace function public.star_catch_claim(p_customer_id uuid, p_guest_key_hash text)
returns table (moved integer, best_run_id uuid)
language plpgsql volatile security definer set search_path = public as $$
begin
  if p_customer_id is null or p_guest_key_hash is null then
    return query select 0, null::uuid; return;
  end if;
  delete from star_catch_runs where guest_key_hash = p_guest_key_hash and status = 'open';
  return query
  with m as (
    update star_catch_runs u
       set customer_id = p_customer_id, guest_key_hash = null, claimed_at = now(),
           eligible = u.eligible and not exists (select 1 from star_catch_blocks b where b.customer_id = p_customer_id)
     where u.guest_key_hash = p_guest_key_hash and u.status = 'finished' and u.finished_at > now() - interval '30 days'
    returning u.id, u.score, u.finished_at)
  select count(*)::integer, (array_agg(m.id order by m.score desc, m.finished_at, m.id))[1] from m;
end;
$$;

-- Each listed Customer's best eligible round, for all time or since Monday 00:00 in Singapore. Equal
-- scores: the earlier finish first. Not listed: no usable first name, hidden, blocked, active Staff by
-- login, or an approved partner by login, email or verified backup email (the matches of
-- is_partner_customer and loadPartnerRow).
create or replace function public.star_catch_bests(p_week boolean, p_sim_versions integer[])
returns table (customer_id uuid, run_id uuid, score integer, finished_at timestamptz, name text)
language sql stable security definer set search_path = public as $$
  select distinct on (r.customer_id) r.customer_id, r.id, r.score, r.finished_at,
         star_catch_display_name(c.first_name, c.last_name)
    from star_catch_runs r join customers c on c.id = r.customer_id
   where r.status = 'finished' and r.eligible and r.sim_version = any (p_sim_versions)
     and star_catch_display_name(c.first_name, c.last_name) is not null
     and (not coalesce(p_week, false)
          or r.finished_at >= date_trunc('week', now() at time zone 'Asia/Singapore') at time zone 'Asia/Singapore')
     and not exists (select 1 from star_catch_blocks b where b.customer_id = r.customer_id)
     and not exists (select 1 from star_catch_hidden h where h.customer_id = r.customer_id)
     and not exists (select 1 from admin_users a where a.auth_user_id = c.auth_user_id and coalesce(a.is_active, false))
     and not exists (select 1 from partner_users pu where pu.application_status = 'approved'
                       and ((c.auth_user_id is not null and pu.auth_user_id = c.auth_user_id)
                            or lower(btrim(pu.email)) = lower(btrim(c.email))
                            or (pu.backup_email_verified and lower(btrim(pu.backup_email)) = lower(btrim(c.email)))))
   order by r.customer_id, r.score desc, r.finished_at, r.id;
$$;

-- The board: the top p_limit (20 unless told, 100 at most), the viewer's own row wherever it stands, and the row above it.
create or replace function public.star_catch_board(p_customer_id uuid, p_week boolean, p_limit integer, p_sim_versions integer[])
returns table (rank bigint, name text, score integer, is_viewer boolean, players bigint)
language sql stable security definer set search_path = public as $$
  with ranked as (
    select b.*, row_number() over (order by b.score desc, b.finished_at, b.run_id) as rank, count(*) over () as players
      from star_catch_bests(p_week, p_sim_versions) b)
  select k.rank, k.name, k.score, k.customer_id = p_customer_id is true, k.players
    from ranked k
   where k.rank <= least(greatest(coalesce(p_limit, 20), 1), 100) or k.customer_id = p_customer_id
      or k.rank = (select v.rank - 1 from ranked v where v.customer_id = p_customer_id)
   order by k.rank;
$$;

-- Where a score finished now would stand: what a guest is shown.
create or replace function public.star_catch_place(p_score integer, p_week boolean, p_sim_versions integer[])
returns bigint language sql stable security definer set search_path = public as $$
  select 1 + count(*) from star_catch_bests(p_week, p_sim_versions) b where b.score >= p_score;
$$;

-- The player's own best (every finished round of theirs, ranked or not), the name they are shown by and
-- whether they hid themselves. Nulls (and not hidden) unless the caller is exactly one of a Customer and a
-- guest key.
drop function if exists public.star_catch_viewer(uuid, text, integer[]);
create or replace function public.star_catch_viewer(p_customer_id uuid, p_guest_key_hash text, p_sim_versions integer[])
returns table (best integer, shown_as text, hidden boolean)
language sql stable security definer set search_path = public as $$
  select (select max(r.score) from star_catch_runs r
           where r.status = 'finished' and r.sim_version = any (p_sim_versions)
             and (r.customer_id = p_customer_id or r.guest_key_hash = p_guest_key_hash)),
         (select star_catch_display_name(c.first_name, c.last_name) from customers c where c.id = p_customer_id),
         exists (select 1 from star_catch_hidden h where h.customer_id = p_customer_id)
   where num_nonnulls(p_customer_id, p_guest_key_hash) = 1
  union all
  select null::integer, null::text, false where num_nonnulls(p_customer_id, p_guest_key_hash) <> 1;
$$;

-- What the result screen shows for one finished round of the caller's: its total and stats as stored,
-- the owner's best before it (rounds that were theirs by then: a claimed round counts from when it was
-- claimed), the name they are shown by, whether this round counts on the board, and for a round that
-- does, the owner's place this week, their best this week and the row directly above (none at 1st).
-- Where this total would stand this week and of all time (shown to a guest). No row unless the caller,
-- named by exactly one of a Customer id and a guest key hash, owns it.
create or replace function public.star_catch_standing(
  p_run_id uuid, p_customer_id uuid, p_guest_key_hash text, p_sim_versions integer[])
returns table (score integer, stats jsonb, best_before integer, shown_as text, on_board boolean,
               week_rank bigint, week_best integer, above_name text, above_score integer,
               would_week bigint, would_all bigint)
language sql stable security definer set search_path = public as $$
  with run as (
    select r.* from star_catch_runs r
     where r.id = p_run_id and r.status = 'finished' and num_nonnulls(p_customer_id, p_guest_key_hash) = 1
       and (r.customer_id = p_customer_id or r.guest_key_hash = p_guest_key_hash)),
  who as (
    select star_catch_display_name(c.first_name, c.last_name) as name,
           not exists (select 1 from star_catch_blocks b where b.customer_id = c.id)
             and not exists (select 1 from star_catch_hidden h where h.customer_id = c.id)
             and not exists (select 1 from admin_users a where a.auth_user_id = c.auth_user_id and coalesce(a.is_active, false))
             and not exists (select 1 from partner_users pu where pu.application_status = 'approved'
                               and ((c.auth_user_id is not null and pu.auth_user_id = c.auth_user_id)
                                    or lower(btrim(pu.email)) = lower(btrim(c.email))
                                    or (pu.backup_email_verified and lower(btrim(pu.backup_email)) = lower(btrim(c.email))))) as visible
      from run join customers c on c.id = run.customer_id),
  week as (
    select b.customer_id, b.name, b.score, row_number() over (order by b.score desc, b.finished_at, b.run_id) as rank
      from star_catch_bests(true, p_sim_versions) b),
  listed as (
    select coalesce((select w.name is not null and w.visible from who w), false)
           and run.eligible and run.sim_version = any (p_sim_versions) as yes
      from run),
  mine as (
    select w.rank, w.score from week w join run on w.customer_id = run.customer_id where (select yes from listed))
  select run.score, run.stats,
         (select max(o.score) from star_catch_runs o
           where o.status = 'finished' and o.id <> run.id and o.sim_version = any (p_sim_versions)
             and coalesce(o.claimed_at, o.finished_at) <= coalesce(run.claimed_at, run.finished_at)
             and (o.customer_id = run.customer_id or o.guest_key_hash = run.guest_key_hash)),
         (select w.name from who w),
         (select yes from listed),
         (select m.rank from mine m),
         (select m.score from mine m),
         (select k.name from week k where k.rank = (select m.rank - 1 from mine m)),
         (select k.score from week k where k.rank = (select m.rank - 1 from mine m)),
         star_catch_place(run.score, true, p_sim_versions),
         star_catch_place(run.score, false, p_sim_versions)
    from run;
$$;

-- The name step: fills first_name, and last_name when one is given, only where the account has no usable
-- one. The first name is 1 to 30 characters once cleaned and must make a name the board can show; the last
-- name 0 to 30. Returns the shown name.
create or replace function public.star_catch_set_name(p_customer_id uuid, p_first text, p_last text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_first text := star_catch_clean_name(p_first);
  v_last  text := star_catch_clean_name(p_last);
  v_name  text;
begin
  if char_length(v_first) not between 1 and 30 or char_length(v_last) > 30
     or star_catch_display_name(v_first, null) is null then
    raise exception 'A first name of 1 to 30 letters, and a last name of 30 at most' using errcode = 'invalid_parameter_value';
  end if;
  update customers c
     set first_name = case when star_catch_display_name(c.first_name, null) is null then v_first else c.first_name end,
         last_name = case when v_last <> '' and star_catch_display_name(c.last_name, null) is null then v_last else c.last_name end
   where c.id = p_customer_id
  returning star_catch_display_name(c.first_name, c.last_name) into v_name;
  return v_name;
end;
$$;

-- "Hide me from the leaderboard", and back. Returns whether the Customer is hidden now.
create or replace function public.star_catch_set_hidden(p_customer_id uuid, p_hidden boolean)
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if p_customer_id is null or p_hidden is null then
    raise exception 'A Customer and a choice' using errcode = 'invalid_parameter_value';
  end if;
  if p_hidden then
    insert into star_catch_hidden (customer_id) values (p_customer_id) on conflict (customer_id) do nothing;
  else
    delete from star_catch_hidden where customer_id = p_customer_id;
  end if;
  return exists (select 1 from star_catch_hidden where customer_id = p_customer_id);
end;
$$;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'star\_catch\_%'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
