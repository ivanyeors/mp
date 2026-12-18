-- Website chat slice 16 (PRD-chat-ai-replies; ADR 0068): ai_note on an AI
-- reply and the wider handoff_detail for an open part
-- (20261218130000_support_chat_composer.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied (never production). It prints `chat slice 16 ok`.
-- ./scripts/check-chat-composer-sql.sh does all of it. Everything runs in one
-- transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
begin
  assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'support_chat_messages' and column_name = 'ai_note'),
    'support_chat_messages.ai_note exists';
  assert not has_column_privilege('anon', 'public.support_chat_messages', 'ai_note', 'select'), 'anon cannot read ai_note';
  assert not has_column_privilege('authenticated', 'public.support_chat_messages', 'ai_note', 'select'), 'authenticated cannot read ai_note';
  assert not has_column_privilege('anon', 'public.support_chat_messages', 'ai_note', 'update'), 'anon cannot write ai_note';
  assert has_column_privilege('service_role', 'public.support_chat_messages', 'ai_note', 'update'), 'service_role writes ai_note';
  assert (select relrowsecurity from pg_class where oid = 'public.support_chat_messages'::regclass), 'support_chat_messages keeps RLS on';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('support_chats', 'support_chat_messages')),
    'no policy: server-only';
end $$;

create temp table t (chat uuid, msg bigint);
grant all on t to service_role;
insert into t (chat) values (gen_random_uuid());
insert into support_chats (id, token_hash, email, status, preview, handler)
select chat, repeat('0', 64), 'two@assertchat16.test', 'open', 'Hi', 'ai' from t;
insert into support_chat_messages (chat_id, sender, body) select chat, 'customer', 'Where is my order, and which size fits me?' from t;
update t set msg = (select id from support_chat_messages m where m.chat_id = t.chat and m.sender = 'customer');

set local role service_role;

do $$
declare
  c uuid := (select chat from t);
  m bigint := (select msg from t);
  ai bigint;
  open_part text := 'price; open: ' || repeat('q', 187);
begin
  ai := insert_ai_reply(c, m, E'Your order is shipped.\n\nSize M suits most side sleepers.', 'orders+product', 'claude-opus-5-5', 3700, 120);
  assert ai is not null, 'a two-part reply is stored with both Expert ids joined by +';
  assert (select ai_expert = 'orders+product' and ai_input_tokens = 3700 and ai_note is null from support_chat_messages where id = ai),
    'the two Expert ids and the summed tokens are kept; ai_note starts null';
  update support_chat_messages set ai_note = 'composer_fallback' where id = ai;
  assert (select ai_note = 'composer_fallback' from support_chat_messages where id = ai), 'composer_fallback is accepted on an ai row';
  begin
    update support_chat_messages set ai_note = 'something_else' where id = ai;
    raise exception 'an unknown ai_note was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set ai_note = 'composer_fallback' where id = m;
    raise exception 'an ai_note on a customer message was accepted';
  exception when check_violation then null;
  end;

  insert into support_chat_messages (chat_id, sender, body) values (c, 'customer', 'And the size?');
  perform insert_ai_reply(c, (select ai_pending_message_id from support_chats where id = c), 'Your order is shipped.', 'orders',
    'claude-opus-5-5', 1, 1, 'failed', open_part, null);
  assert (select handler = 'team' and handoff_detail = open_part and char_length(handoff_detail) = 200 from support_chats where id = c),
    'a 200-character open-part detail is stored with the Handoff';
  begin
    update support_chats set handoff_detail = open_part || 'x' where id = c;
    raise exception 'a 201-character handoff_detail was accepted';
  exception when check_violation then null;
  end;

  delete from support_chats where id = c;
  assert not exists (select 1 from support_chat_messages where id = ai), 'a chat delete removes the two-part reply';
end $$;

reset role;
rollback;

select 'chat slice 16 ok';
