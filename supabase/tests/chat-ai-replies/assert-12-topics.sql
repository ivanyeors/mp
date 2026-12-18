-- Website chat slice 12 (PRD-chat-ai-replies; ADR 0068): the Router's intent
-- and tokens, and the Chat topics on the customer's message
-- (20261218110000_support_chat_router.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied (never production). It prints `chat slice 12 ok`.
-- ./scripts/check-chat-router-sql.sh does all of it. Everything runs in one
-- transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
declare col text;
begin
  foreach col in array array['topics', 'generic_question'] loop
    assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'support_chat_messages' and column_name = col),
      format('support_chat_messages.%s exists', col);
    assert not has_column_privilege('anon', 'public.support_chat_messages', col, 'select'), format('anon cannot read %s', col);
    assert not has_column_privilege('authenticated', 'public.support_chat_messages', col, 'select'), format('authenticated cannot read %s', col);
    assert not has_column_privilege('anon', 'public.support_chat_messages', col, 'update'), format('anon cannot write %s', col);
    assert not has_column_privilege('authenticated', 'public.support_chat_messages', col, 'update'), format('authenticated cannot write %s', col);
    assert has_column_privilege('service_role', 'public.support_chat_messages', col, 'update'), format('service_role writes %s', col);
  end loop;
  foreach col in array array['ai_intent', 'ai_router_input_tokens', 'ai_router_output_tokens', 'handoff_expert'] loop
    assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'support_chats' and column_name = col),
      format('support_chats.%s exists', col);
    assert not has_column_privilege('anon', 'public.support_chats', col, 'select'), format('anon cannot read %s', col);
    assert not has_column_privilege('authenticated', 'public.support_chats', col, 'select'), format('authenticated cannot read %s', col);
  end loop;
  assert (select data_type from information_schema.columns where table_name = 'support_chat_messages' and column_name = 'topics') = 'ARRAY',
    'topics is a text array';
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'support_chats'
                      and column_name in ('topics', 'generic_question')),
    'the chat row has no topics: tags live on the message, so nothing is overwritten';
  assert (select relrowsecurity from pg_class where oid = 'public.support_chat_messages'::regclass), 'support_chat_messages keeps RLS on';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('support_chats', 'support_chat_messages')),
    'no policy: server-only';
  assert exists (select 1 from pg_indexes where indexname = 'support_chat_messages_topics_created_idx'
                   and indexdef like '%(created_at)%' and indexdef like '%WHERE (topics IS NOT NULL)%'),
    'a partial index on tagged messages by created_at, for the monthly counts';

  assert not has_function_privilege('anon', 'public.record_chat_route(uuid, bigint, text, int, int)', 'execute'), 'anon cannot call record_chat_route';
  assert not has_function_privilege('authenticated', 'public.record_chat_route(uuid, bigint, text, int, int)', 'execute'),
    'authenticated cannot call record_chat_route';
  assert not exists (select 1 from information_schema.routine_privileges
                      where routine_schema = 'public' and routine_name = 'record_chat_route' and grantee = 'PUBLIC'),
    'nothing granted to PUBLIC';
  assert has_function_privilege('service_role', 'public.record_chat_route(uuid, bigint, text, int, int)', 'execute'),
    'service_role can call record_chat_route';
end $$;

create temp table t (name text primary key, chat uuid, msg bigint);
grant all on t to service_role;
insert into t (name, chat) values ('a', gen_random_uuid()), ('b', gen_random_uuid());
insert into support_chats (id, token_hash, email, status, preview, handler)
select chat, repeat('0', 64), name || '@assertchat12.test', 'open', 'Hi', 'ai' from t;
insert into support_chat_messages (chat_id, sender, body) select chat, 'customer', 'Do you sell pillow sprays?' from t;
update t set msg = (select id from support_chat_messages m where m.chat_id = t.chat and m.sender = 'customer');
insert into support_chat_messages (chat_id, sender, body, ai_expert, ai_model)
select chat, 'ai', 'A reply.', 'general', 'claude-opus-5-5' from t where name = 'a';
insert into support_chat_messages (chat_id, sender, body, staff_name) select chat, 'staff', 'Hello', 'Darren' from t where name = 'b';

set local role service_role;

do $$
declare a uuid := (select chat from t where name = 'a');
        b uuid := (select chat from t where name = 'b');
        ma bigint := (select msg from t where name = 'a');
        mb bigint := (select msg from t where name = 'b');
        n int;
begin
  -- the job's tag write, written once
  update support_chat_messages set topics = '{delivery,other}', generic_question = 'Do you sell pillow sprays?'
   where id = ma and chat_id = a and sender = 'customer' and topics is null;
  get diagnostics n = row_count;
  assert n = 1, 'the first tag write lands';
  update support_chat_messages set topics = '{complaint}', generic_question = null
   where id = ma and chat_id = a and sender = 'customer' and topics is null;
  get diagnostics n = row_count;
  assert n = 0, 'a second tag write for the same message changes nothing';
  assert (select topics = '{delivery,other}' from support_chat_messages where id = ma), 'the first tags are kept';

  update support_chat_messages set topics = '{delivery}' where id = mb;
  assert (select generic_question is null from support_chat_messages where id = mb), 'a fixed topic alone is accepted';

  begin
    update support_chat_messages set topics = '{delivery}' where chat_id = a and sender = 'ai';
    raise exception 'topics on an ai row were accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{delivery}' where chat_id = b and sender = 'staff';
    raise exception 'topics on a staff row were accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{delivery,payment,prices}' where id = mb;
    raise exception 'three topics were accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{}' where id = mb;
    raise exception 'an empty topic list was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{other}', generic_question = 'Is order 1234 here?' where id = mb;
    raise exception 'a Generic question with four digits was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{other}', generic_question = 'Can a@b.co change it?' where id = mb;
    raise exception 'a Generic question with @ was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = null, generic_question = 'Do you sell pillow sprays?' where id = mb;
    raise exception 'a Generic question without topics was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{delivery}', generic_question = 'Do you sell pillow sprays?' where id = mb;
    raise exception 'a Generic question for a fixed topic (no other) was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{other}', generic_question = repeat('a', 151) where id = mb;
    raise exception 'a 151-character Generic question was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = array['delivery', null], generic_question = 'Do you sell pillow sprays?' where id = mb;
    raise exception 'a Generic question with topics {delivery,NULL} (no other) was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = array['other', null], generic_question = null where id = mb;
    raise exception 'a null topic id was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{delivery,delivery}', generic_question = null where id = mb;
    raise exception 'a repeated topic id was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{{delivery,other}}', generic_question = null where id = mb;
    raise exception 'a two-dimensional topic list was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set topics = '{other}', generic_question = E' \t ' where id = mb;
    raise exception 'a whitespace-only Generic question was accepted';
  exception when check_violation then null;
  end;
  update support_chat_messages set topics = '{delivery,other}', generic_question = 'Do you sell pillow sprays?' where id = mb;
  assert (select generic_question = 'Do you sell pillow sprays?' from support_chat_messages where id = mb), 'with other, the sentence is accepted';

  -- the Router's tokens add up, and its intent is stored only while the chat waits for that message
  update support_chats set ai_pending_message_id = ma, ai_pending_at = now() where id = a;
  perform record_chat_route(a, ma, 'Wants to know about sprays.', 900, 40);
  perform record_chat_route(a, ma, null, 100, 10);
  assert (select ai_router_input_tokens = 1000 and ai_router_output_tokens = 50 and ai_intent = 'Wants to know about sprays.' from support_chats where id = a),
    'tokens are summed and the intent stored';
  perform record_chat_route(a, ma + 1000, 'An older job''s intent.', 5, 5);
  assert (select ai_intent = 'Wants to know about sprays.' and ai_router_input_tokens = 1005 from support_chats where id = a),
    'a job the chat no longer waits for adds its tokens but not its intent';
  -- a new customer message clears the last message's intent in the write that marks it pending
  insert into support_chat_messages (chat_id, sender, body) values (a, 'customer', 'I can''t breathe');
  assert (select ai_intent is null and ai_pending_message_id <> ma from support_chats where id = a),
    'a new customer message leaves no intent from the message before';
  perform record_chat_route(a, (select ai_pending_message_id from support_chats where id = a), null, 10, 1);
  assert (select ai_intent is null from support_chats where id = a), 'a Router call with no intent leaves none';
  begin
    update support_chats set ai_router_input_tokens = -1 where id = a;
    raise exception 'negative Router tokens were accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chats set handoff_expert = 'general' where id = a;
    raise exception 'a handoff_expert without a Handoff was accepted';
  exception when check_violation then null;
  end;

  delete from support_chats where id = a;
  assert not exists (select 1 from support_chat_messages where id = ma), 'a chat delete removes the tagged message';
end $$;

reset role;
rollback;

select 'chat slice 12 ok';
