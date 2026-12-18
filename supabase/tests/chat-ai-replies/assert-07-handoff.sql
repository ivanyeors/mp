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
  foreach col in array array['handoff_summary', 'handoff_telegram_message_id', 'handoff_posted_at', 'handoff_notice_claimed_at', 'handoff_reminded_at', 'team_replied_at'] loop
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

  assert (select relrowsecurity from pg_class where oid = 'public.support_chat_telegram_notes'::regclass),
    'support_chat_telegram_notes has RLS on';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'support_chat_telegram_notes'),
    'support_chat_telegram_notes has no policy: server-only';
  assert not has_table_privilege('anon', 'public.support_chat_telegram_notes', 'select'), 'anon cannot read the notes';
  assert not has_table_privilege('authenticated', 'public.support_chat_telegram_notes', 'select'), 'authenticated cannot read the notes';
  assert not has_table_privilege('anon', 'public.support_chat_telegram_notes', 'insert'), 'anon cannot add a note';
  assert not has_table_privilege('authenticated', 'public.support_chat_telegram_notes', 'insert'), 'authenticated cannot add a note';
  assert has_table_privilege('service_role', 'public.support_chat_telegram_notes', 'insert'), 'service_role adds notes';

  assert (select count(*) from pg_proc where proname = 'insert_ai_reply' and pronamespace = 'public'::regnamespace) = 1,
    'insert_ai_reply has one overload: the nine-argument one is dropped';
  assert (select prosecdef from pg_proc where oid = 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)'::regprocedure),
    'insert_ai_reply is security definer';
  assert (select proconfig from pg_proc where oid = 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)'::regprocedure)
           = array['search_path=public'], 'its search_path is pinned';
  assert not has_function_privilege('anon', 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)', 'execute'),
    'anon cannot call insert_ai_reply';
  assert not has_function_privilege('authenticated', 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)', 'execute'),
    'authenticated cannot call insert_ai_reply';
  assert not exists (select 1 from information_schema.routine_privileges
                      where routine_schema = 'public' and routine_name = 'insert_ai_reply' and grantee = 'PUBLIC'),
    'nothing granted to PUBLIC';
  assert has_function_privilege('service_role', 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)', 'execute'),
    'service_role can call insert_ai_reply';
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

-- The AI's Handoff reason and summary land in one write.
insert into t values ('tool', gen_random_uuid()), ('plain', gen_random_uuid());
insert into support_chats (id, token_hash, email, status, preview, handler)
select chat, repeat('0', 64), name || '@assertchat07.test', 'open', 'Hi', 'ai' from t where name in ('tool', 'plain');
insert into support_chat_messages (chat_id, sender, body) select chat, 'customer', 'Change my address' from t where name in ('tool', 'plain');
update support_chats c set ai_pending_message_id = m.id
  from support_chat_messages m where m.chat_id = c.id and c.id in (select chat from t where name in ('tool', 'plain'));

set local role service_role;
select insert_ai_reply(c.id, c.ai_pending_message_id, 'The team will change it.', 'orders', 'claude-opus-5-5', 1, 1,
                       'needs_action', null, 'Customer wants the delivery address changed.')
  from support_chats c where c.id = (select chat from t where name = 'tool');
select insert_ai_reply(c.id, c.ai_pending_message_id, 'A reply.', 'general', 'claude-opus-5-5', 1, 1, null::text, null::text)
  from support_chats c where c.id = (select chat from t where name = 'plain');
insert into support_chat_telegram_notes (telegram_message_id, chat_id, kind) select 9001, chat, 'reminder' from t where name = 'a';
insert into support_chat_telegram_notes (telegram_message_id, chat_id, kind) values (9002, null, 'morning_list');
reset role;

do $$
declare tool uuid := (select chat from t where name = 'tool');
        plain uuid := (select chat from t where name = 'plain');
        a uuid := (select chat from t where name = 'a');
begin
  assert (select handler = 'team' and handoff_reason = 'needs_action' and handed_off_at is not null
                 and handoff_summary = 'Customer wants the delivery address changed.' from support_chats where id = tool),
    'the reply, the reason and the summary are one write';
  assert (select handler = 'ai' and handoff_summary is null from support_chats where id = plain),
    'a reply with no Handoff stores no summary (the nine named arguments still call it)';

  begin
    insert into support_chat_telegram_notes (telegram_message_id, chat_id, kind) values (9003, null, 'reminder');
    raise exception 'a reminder note with no chat was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_telegram_notes (telegram_message_id, chat_id, kind) values (9004, a, 'morning_list');
    raise exception 'a morning list tied to one chat was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_telegram_notes (telegram_message_id, chat_id, kind) values (9005, a, 'anything');
    raise exception 'an unknown note kind was accepted';
  exception when check_violation then null;
  end;
  delete from support_chats where id = a;
  assert not exists (select 1 from support_chat_telegram_notes where telegram_message_id = 9001), 'a chat''s notes go with it';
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
