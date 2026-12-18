-- Website chat slice 07 (PRD-chat-ai-replies; ADR 0068): the Handoff notice
-- columns (20261218090000_support_chat_handoff.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied and the dblink extension available (never production),
-- with :conn a libpq connection string back to the same database. It prints
-- `chat slice 07 ok`. ./scripts/check-chat-handoff-sql.sh does all of it.
--
-- Part 1 runs in one transaction that is rolled back. Part 2 needs two real
-- sessions, so it commits one chat through dblink and deletes it at the end.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
declare col text;
begin
  assert (select relrowsecurity from pg_class where oid = 'public.support_chats'::regclass), 'support_chats keeps RLS on';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'support_chats'),
    'support_chats has no policy: server-only';
  foreach col in array array['handoff_summary', 'handoff_telegram_message_id', 'handoff_posted_at', 'handoff_notice_claimed_at', 'handoff_reminded_at'] loop
    assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'support_chats' and column_name = col),
      format('%s exists', col);
    assert not has_column_privilege('anon', 'public.support_chats', col, 'select'), format('anon cannot read %s', col);
    assert not has_column_privilege('authenticated', 'public.support_chats', col, 'select'), format('authenticated cannot read %s', col);
    assert not has_column_privilege('anon', 'public.support_chats', col, 'update'), format('anon cannot write %s', col);
    assert not has_column_privilege('authenticated', 'public.support_chats', col, 'update'), format('authenticated cannot write %s', col);
    assert has_column_privilege('service_role', 'public.support_chats', col, 'update'), format('service_role writes %s', col);
  end loop;
  assert (select data_type from information_schema.columns where table_name = 'support_chats' and column_name = 'handoff_telegram_message_id') = 'bigint',
    'the notice id is a bigint, as Telegram ids are';
  assert exists (select 1 from pg_indexes where indexname = 'support_chats_handoff_telegram_message_id_key'
                   and indexdef like 'CREATE UNIQUE INDEX%' and indexdef like '%WHERE (handoff_telegram_message_id IS NOT NULL)%'),
    'the notice id is unique where set';
end $$;

create temp table t (name text primary key, chat uuid);
grant all on t to service_role;
insert into t values ('a', gen_random_uuid()), ('b', gen_random_uuid()), ('fresh', gen_random_uuid());
insert into support_chats (id, token_hash, email, status, preview, handler, handoff_reason, handed_off_at)
select chat, repeat('0', 64), name || '@assertchat07.test', 'open', 'Hi',
       case when name = 'fresh' then 'ai' else 'team' end,
       case when name = 'fresh' then null else 'customer_asked' end,
       case when name = 'fresh' then null else now() end
  from t;

set local role service_role;
update support_chats set handoff_summary = repeat('s', 600) where id = (select chat from t where name = 'a');
update support_chats set handoff_telegram_message_id = 555, handoff_posted_at = now() where id = (select chat from t where name = 'a');
update support_chats set handoff_reminded_at = now() where id = (select chat from t where name = 'a');
reset role;

do $$
declare a uuid := (select chat from t where name = 'a');
        b uuid := (select chat from t where name = 'b');
        fresh uuid := (select chat from t where name = 'fresh');
        n int;
begin
  assert (select char_length(handoff_summary) = 600 and handoff_telegram_message_id = 555 from support_chats where id = a),
    'service_role stores a summary of 600 characters and the notice id';

  begin
    update support_chats set handoff_summary = repeat('s', 601) where id = a;
    raise exception 'a 601-character summary was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chats set handoff_telegram_message_id = 555, handoff_posted_at = now() where id = b;
    raise exception 'two chats took one notice id';
  exception when unique_violation then null;
  end;
  begin
    update support_chats set handoff_posted_at = now() where id = b;
    raise exception 'a posted time without a notice id was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chats set handoff_summary = 'x' where id = fresh;
    raise exception 'a summary on a chat with no Handoff was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chats set handoff_reminded_at = now() where id = fresh;
    raise exception 'a reminder on a chat with no Handoff was accepted';
  exception when check_violation then null;
  end;

  update support_chats set handoff_notice_claimed_at = now() where id = b and handoff_posted_at is null and handoff_notice_claimed_at is null;
  get diagnostics n = row_count;
  assert n = 1, 'the first claim takes the notice';
  update support_chats set handoff_notice_claimed_at = now() where id = b and handoff_posted_at is null and handoff_notice_claimed_at is null;
  get diagnostics n = row_count;
  assert n = 0, 'a second claim takes nothing';
end $$;

rollback;

-- Part 2: two claims at once take the notice once. The first holds the row
-- lock; the second waits, re-reads the row and finds it claimed.
create extension if not exists dblink;
\set q_conn '\'' :conn '\''
select dblink_connect('poll_a', :q_conn);
select dblink_connect('poll_b', :q_conn);

create temp table race as select gen_random_uuid() as chat;
insert into support_chats (id, token_hash, email, status, preview, handler, handoff_reason, handed_off_at)
select chat, repeat('0', 64), 'race@assertchat07.test', 'open', 'Hi', 'team', 'needs_action', now() from race;

select dblink_exec('poll_a', 'set role service_role');
select dblink_exec('poll_b', 'set role service_role');
select dblink_exec('poll_a', 'begin');
create temp table claim_a as
select * from dblink('poll_a', format(
  'update support_chats set handoff_notice_claimed_at = now() where id = %L and handoff_posted_at is null and handoff_notice_claimed_at is null returning id',
  (select chat from race))) as x(id uuid);
select dblink_send_query('poll_b', format(
  'update support_chats set handoff_notice_claimed_at = now() where id = %L and handoff_posted_at is null and handoff_notice_claimed_at is null returning id',
  (select chat from race)));
select pg_sleep(0.5);

do $$
begin
  assert dblink_is_busy('poll_b') = 1, 'the second claim waits for the first one''s row lock';
end $$;

select dblink_exec('poll_a', 'commit');
create temp table claim_b as select * from dblink_get_result('poll_b') as x(id uuid);

do $$
begin
  assert (select count(*) from claim_a) = 1, 'the first poll claims the notice';
  assert (select count(*) from claim_b) = 0, 'the second poll claims nothing, so the notice is posted once';
end $$;

select dblink_disconnect('poll_a');
select dblink_disconnect('poll_b');
delete from support_chats where id = (select chat from race);

select 'chat slice 07 ok';
