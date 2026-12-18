-- Website chat slice 06 (PRD-chat-ai-replies; ADR 0068): an AI reply is never
-- stored after the team took the chat, after it ended, for an answer a newer
-- message replaced, or into a full chat
-- (20261217180000_support_chat_ai_replies.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied and the dblink extension available (never production),
-- with :conn a libpq connection string back to the same database. It prints
-- `chat slice 06 ok`. ./scripts/check-chat-ai-reply-sql.sh does all of it.
--
-- Part 1 runs in one transaction that is rolled back. Part 2 needs two real
-- sessions, so it commits one chat through dblink and deletes it at the end.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
begin
  assert (select prosecdef from pg_proc where oid = 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)'::regprocedure),
    'insert_ai_reply is security definer';
  assert (select proconfig from pg_proc where oid = 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)'::regprocedure)
           = array['search_path=public'], 'search_path is pinned';
  assert not has_function_privilege('anon', 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)', 'execute'),
    'anon cannot call insert_ai_reply';
  assert not has_function_privilege('authenticated', 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)', 'execute'),
    'authenticated cannot call insert_ai_reply';
  assert not exists (
    select 1 from information_schema.routine_privileges
     where routine_schema = 'public' and routine_name = 'insert_ai_reply' and grantee = 'PUBLIC'),
    'nothing granted to PUBLIC';
  assert (select count(*) from pg_proc where proname = 'insert_ai_reply' and pronamespace = 'public'::regnamespace) = 1,
    'insert_ai_reply has one overload, the ten-argument one (slice 07 added p_handoff_summary)';
  assert has_function_privilege('service_role', 'public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)', 'execute'),
    'service_role can call insert_ai_reply';
  assert exists (select 1 from pg_indexes where indexname = 'support_chat_messages_ai_created_idx'
                   and indexdef like '%(created_at)%' and indexdef like '%WHERE (sender = ''ai''::text)%'),
    'partial index on ai rows by created_at';
  assert not has_table_privilege('anon', 'public.support_chats', 'select'), 'anon still cannot read chats';
end $$;

create temp table t (name text primary key, chat uuid, msg bigint);
grant all on t to service_role;

create or replace function pg_temp.new_chat(p_name text, p_handler text, p_status text default 'open') returns void
language plpgsql as $$
declare c uuid := gen_random_uuid(); m bigint;
begin
  insert into support_chats (id, token_hash, email, status, preview, handler, ended_at)
  values (c, repeat('0', 64), p_name || '@assertchat06.test', p_status, 'Hi', p_handler,
          case when p_status = 'ended' then now() end);
  insert into support_chat_messages (chat_id, sender, body) values (c, 'customer', 'Which size fits me?') returning id into m;
  update support_chats set ai_pending_message_id = m, ai_pending_at = now() where id = c;
  insert into t values (p_name, c, m);
end $$;

select pg_temp.new_chat('ok', 'ai');
select pg_temp.new_chat('team', 'team');
select pg_temp.new_chat('ended', 'ai', 'ended');
select pg_temp.new_chat('newer', 'ai');
select pg_temp.new_chat('full', 'ai');
select pg_temp.new_chat('nearly', 'ai');
select pg_temp.new_chat('handed', 'ai');
select pg_temp.new_chat('staffed', 'ai');
select pg_temp.new_chat('health', 'ai');
select pg_temp.new_chat('health_team', 'team');
select pg_temp.new_chat('unpaired', 'ai');
update support_chats set ai_pending_message_id = null, ai_pending_at = null where id = (select chat from t where name = 'unpaired');

-- 'staffed': a Team reply was stored but its Handoff write failed, so the
-- chat is still the AI's and still waiting for this answer.
insert into support_chat_messages (chat_id, sender, body, staff_name)
select chat, 'staff', 'Darren here', 'Darren' from t where name = 'staffed';

-- 'newer': a second customer message replaced the pending answer.
with m as (
  insert into support_chat_messages (chat_id, sender, body)
  select chat, 'customer', 'And the price?' from t where name = 'newer' returning id
)
update support_chats set ai_pending_message_id = (select id from m), ai_pending_at = now()
 where id = (select chat from t where name = 'newer');

-- 'full' has 200 messages, 'nearly' 199.
insert into support_chat_messages (chat_id, sender, body)
select (select chat from t where name = 'full'), 'customer', 'more' from generate_series(1, 199);
insert into support_chat_messages (chat_id, sender, body)
select (select chat from t where name = 'nearly'), 'customer', 'more' from generate_series(1, 198);
update support_chats s set ai_pending_message_id = t.msg from t where s.id = t.chat and t.name in ('full', 'nearly');

-- Every chat keeps a pending id that matches its message, so only the
-- handler or status check can refuse 'team', 'ended' and 'handed'.
-- 'handed': a Handoff happened (the conditional update every Handoff is),
-- leaving the pending pair as a crashed Handoff would.
update support_chats
   set handler = 'team', handoff_reason = 'staff_replied', handed_off_at = now()
 where id = (select chat from t where name = 'handed') and handler = 'ai';

set local role service_role;
create temp table r as
select name,
       insert_ai_reply(chat, msg, 'A reply.', 'general', 'claude-opus-5-5', 1200, 80, null::text, null::text) as id
  from t where name not like 'health%' and name <> 'unpaired';
insert into r
select name, insert_ai_reply(chat, null, 'A reply.', 'general', 'claude-opus-5-5', 1, 1, null::text, null::text)
  from t where name = 'unpaired';
insert into r
select name, insert_ai_reply(chat, msg, 'Fixed health reply.', 'fixed:health', null, null, null, 'health_question', 'claims')
  from t where name like 'health%';
reset role;

do $$
declare
  ai_rows int;
begin
  assert (select id from r where name = 'ok') is not null, 'an open AI chat waiting for this answer gets the reply';
  assert (select id from r where name = 'nearly') is not null, 'a chat at 199 messages still takes the reply';
  assert (select id from r where name = 'team') is null, 'no reply when handler = team';
  assert (select id from r where name = 'handed') is null, 'no reply after a Handoff';
  assert (select id from r where name = 'staffed') is null, 'no reply once the chat holds a Team reply';
  assert (select id from r where name = 'ended') is null, 'no reply when the chat ended';
  assert (select id from r where name = 'newer') is null, 'no reply for an answer a newer message replaced';
  assert (select id from r where name = 'full') is null, 'no reply at 200 messages';

  assert (select id from r where name = 'unpaired') is null, 'a null answer refuses, even on a chat with no pending pair';
  assert (select id from r where name = 'health') is not null, 'the health Fixed reply is stored';
  assert (select handler = 'team' and handoff_reason = 'health_question' and handoff_detail = 'claims'
                 and ai_pending_message_id is null
                 and handed_off_at = (select created_at from support_chat_messages where id = (select id from r where name = 'health'))
            from support_chats where id = (select chat from t where name = 'health')),
    'the health Fixed reply and its Handoff are one write, at one time';
  assert (select id from r where name = 'health_team') is null, 'no Fixed reply in a team chat';
  assert (select handoff_reason is null from support_chats where id = (select chat from t where name = 'health_team')),
    'a refused Fixed reply hands nothing off';
  assert (select handler = 'ai' and handoff_reason is null from support_chats where id = (select chat from t where name = 'ok')),
    'an ordinary reply hands nothing off';

  select count(*) into ai_rows from support_chat_messages m join t on t.chat = m.chat_id where m.sender = 'ai';
  assert ai_rows = 3, format('exactly two ai rows were stored, got %s', ai_rows);
  assert (select count(*) from support_chat_messages where chat_id = (select chat from t where name = 'full')) = 200,
    'the full chat is untouched';

  assert (select ai_pending_message_id is null and ai_pending_at is null
            from support_chats where id = (select chat from t where name = 'ok')), 'the pending pair is cleared';
  assert (select ai_pending_message_id is not null from support_chats where id = (select chat from t where name = 'newer')),
    'a refused insert leaves the newer pending answer alone';
  assert (select ai_expert = 'general' and ai_model = 'claude-opus-5-5' and ai_input_tokens = 1200 and ai_output_tokens = 80
            from support_chat_messages where id = (select id from r where name = 'ok')), 'usage is stored on the ai row';
end $$;

-- Constraints.
do $$
declare c uuid := (select chat from t where name = 'ok');
begin
  begin
    insert into support_chat_messages (chat_id, sender, body, ai_model) values (c, 'customer', 'x', 'claude-opus-5-5');
    raise exception 'a customer row with ai_model was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_messages (chat_id, sender, body, staff_name, ai_expert) values (c, 'staff', 'x', 'Darren', 'general');
    raise exception 'a staff row with ai_expert was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_messages (chat_id, sender, body, ai_expert, ai_output_tokens) values (c, 'ai', 'x', 'general', -1);
    raise exception 'negative tokens were accepted';
  exception when check_violation then null;
  end;
  insert into support_chat_messages (chat_id, sender, body, ai_expert) values (c, 'ai', 'Fixed', 'fixed:health');
  begin
    update support_chats set ai_pending_at = now(), ai_pending_message_id = null where id = c;
    raise exception 'a pending time without an id was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chats set handoff_reason = 'failed' where id = c;
    raise exception 'a reason without handed_off_at was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chats set handoff_reason = 'failed', handed_off_at = now() where id = c;
    raise exception 'a Handoff reason on an ai chat was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chats set handler = 'team', handoff_reason = 'bored', handed_off_at = now() where id = c;
    raise exception 'an unknown Handoff reason was accepted';
  exception when check_violation then null;
  end;
end $$;

-- A customer message stored in an open AI chat sets the pending pair in the
-- same statement; no other message, and no other chat, does.
do $$
begin
  assert exists (select 1 from pg_trigger where tgname = 'support_chat_messages_mark_ai_pending'
                   and tgrelid = 'public.support_chat_messages'::regclass and tgenabled = 'O'),
    'the pending trigger is on support_chat_messages';
  assert not has_function_privilege('anon', 'public.support_chat_mark_ai_pending()', 'execute'), 'anon cannot run the trigger function';
  assert not has_function_privilege('authenticated', 'public.support_chat_mark_ai_pending()', 'execute'),
    'authenticated cannot run the trigger function';
end $$;

create temp table p (name text primary key, chat uuid);
grant all on p to service_role;
insert into p values ('ai', gen_random_uuid()), ('team', gen_random_uuid()), ('ended', gen_random_uuid());
insert into support_chats (id, token_hash, email, status, preview, handler, ended_at)
select chat, repeat('0', 64), name || '@assertchat06p.test', case when name = 'ended' then 'ended' else 'open' end, 'Hi',
       case when name = 'team' then 'team' else 'ai' end, case when name = 'ended' then now() end
  from p;

set local role service_role;
create temp table pm as
with ins as (
  insert into support_chat_messages (chat_id, sender, body) select chat, 'customer', 'Hi' from p returning chat_id, id
)
select p.name, ins.id from ins join p on p.chat = ins.chat_id;
reset role;

do $$
declare
  ai uuid := (select chat from p where name = 'ai');
  first_id bigint := (select id from pm where name = 'ai');
  second_id bigint;
begin
  assert (select ai_pending_message_id = first_id and ai_pending_at is not null from support_chats where id = ai),
    'a customer message in an open AI chat sets the pending pair';
  assert (select ai_pending_message_id is null from support_chats where id = (select chat from p where name = 'team')),
    'no pending pair in a team chat';
  assert (select ai_pending_message_id is null from support_chats where id = (select chat from p where name = 'ended')),
    'no pending pair in an ended chat';

  insert into support_chat_messages (chat_id, sender, body) values (ai, 'customer', 'And the price?') returning id into second_id;
  assert (select ai_pending_message_id from support_chats where id = ai) = second_id, 'a newer customer message takes the pending pair';

  insert into support_chat_messages (chat_id, sender, body, staff_name) values (ai, 'staff', 'Darren here', 'Darren');
  insert into support_chat_messages (chat_id, sender, body, ai_expert) values (ai, 'ai', 'Hello', 'general');
  assert (select ai_pending_message_id from support_chats where id = ai) = second_id, 'staff and ai rows leave the pending pair alone';
end $$;

rollback;

-- Part 2: a Handoff holding the row lock makes a concurrent insert_ai_reply
-- wait, and then return null.
create extension if not exists dblink;
\set q_conn '\'' :conn '\''
select dblink_connect('handoff', :q_conn);
select dblink_connect('job', :q_conn);

create temp table race as select gen_random_uuid() as chat, null::bigint as msg;
insert into support_chats (id, token_hash, email, status, preview, handler)
select chat, repeat('0', 64), 'race@assertchat06.test', 'open', 'Hi', 'ai' from race;
with m as (
  insert into support_chat_messages (chat_id, sender, body) select chat, 'customer', 'Hi' from race returning id
)
update race set msg = (select id from m);
update support_chats set ai_pending_message_id = (select msg from race), ai_pending_at = now()
 where id = (select chat from race);

select dblink_exec('handoff', 'begin');
select dblink_exec('handoff', format(
  'update support_chats set handler = %L, handoff_reason = %L, handed_off_at = now(), ai_pending_message_id = null, ai_pending_at = null where id = %L and handler = %L',
  'team', 'staff_replied', (select chat from race), 'ai'));

select dblink_exec('job', 'set role service_role');
select dblink_send_query('job', format(
  'select insert_ai_reply(%L::uuid, %s, %L, %L, %L, 1, 1, null::text, null::text)',
  (select chat from race), (select msg from race), 'Late reply', 'general', 'claude-opus-5-5'));
select pg_sleep(0.5);

do $$
begin
  assert dblink_is_busy('job') = 1, 'insert_ai_reply waits for the Handoff''s row lock';
end $$;

select dblink_exec('handoff', 'commit');

create temp table late as select * from dblink_get_result('job') as x(id bigint);

do $$
begin
  assert (select count(*) from late) = 1 and (select id from late) is null, 'the waiting insert returns null once the Handoff commits';
  assert (select count(*) from support_chat_messages where chat_id = (select chat from race) and sender = 'ai') = 0,
    'no ai row after the team took the chat';
  assert (select handler = 'team' and handoff_reason = 'staff_replied' from support_chats where id = (select chat from race)),
    'the Handoff stands';
end $$;

select dblink_disconnect('handoff');
select dblink_disconnect('job');
delete from support_chats where id = (select chat from race);

select 'chat slice 06 ok';
