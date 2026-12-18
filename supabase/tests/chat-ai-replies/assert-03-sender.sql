-- Website chat slice 03 (PRD-chat-ai-replies; ADR 0068): the `ai` sender and
-- the chat's Handler, asserted against real Postgres
-- (20261217160300_support_chat_ai_sender.sql).
--
-- Run from the repository root against a database with every migration
-- applied (a throwaway local one, never production). It prints one line,
-- `chat slice 03 ok`:
--
--   psql -d <db> -v ON_ERROR_STOP=1 -q -X -t -A -f supabase/tests/chat-ai-replies/assert-03-sender.sql
--
-- ./scripts/check-chat-ai-sender-sql.sh does all of it, the migration twice.
-- Everything runs in one transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

-- ---------------------------------------------------------------- structure
-- Two other checks read sender to tie a column to one sender and are not
-- sender checks: support_chat_messages_staff_name (staff_name only on
-- `staff`) and support_chat_messages_ai_fields (slice 06: the ai_* columns
-- only on `ai`) and support_chat_messages_topics_on_customer (slice 12:
-- Chat topics only on `customer`) and support_chat_messages_ai_marks_on_ai
-- (slice 15: the marks only on `ai`). Every other check that mentions sender is one.
do $$
begin
  assert (select count(*) from pg_constraint
           where conrelid = 'public.support_chat_messages'::regclass
             and contype = 'c'
             and pg_get_constraintdef(oid) like '%sender%'
             and conname not in ('support_chat_messages_staff_name', 'support_chat_messages_ai_fields', 'support_chat_messages_topics_on_customer',
                         'support_chat_messages_ai_note_check', 'support_chat_messages_ai_marks_on_ai')) = 1,
    'exactly one sender check on support_chat_messages';
  assert (select pg_get_constraintdef(oid) from pg_constraint
           where conrelid = 'public.support_chat_messages'::regclass
             and conname = 'support_chat_messages_sender_check')
         = 'CHECK ((sender = ANY (ARRAY[''customer''::text, ''staff''::text, ''ai''::text])))',
    'the sender check allows exactly customer, staff and ai';
  assert (select column_default from information_schema.columns
           where table_schema = 'public' and table_name = 'support_chats' and column_name = 'handler') = '''team''::text',
    'handler defaults to team';
  assert (select is_nullable from information_schema.columns
           where table_schema = 'public' and table_name = 'support_chats' and column_name = 'handler') = 'NO',
    'handler is not null';
end $$;

-- ---------------------------------------------------------------- fixtures
insert into support_chats (id, token_hash, email, preview)
values ('03030303-0000-4000-8000-0000000000c1', repeat('a', 64), 'ann@assertchat03.test', 'Which size fits me?');

do $$
declare
  chat uuid := '03030303-0000-4000-8000-0000000000c1';
begin
  assert (select handler from support_chats where id = chat) = 'team', 'a new chat is handled by the team';

  insert into support_chat_messages (chat_id, sender, body) values (chat, 'customer', 'Which size fits me?');
  insert into support_chat_messages (chat_id, sender, body) values (chat, 'ai', 'Most people choose Mpillow Premium.');
  insert into support_chat_messages (chat_id, sender, body, staff_name) values (chat, 'staff', 'Hi, Darren here.', 'Darren');
  assert (select count(*) from support_chat_messages where chat_id = chat and sender = 'ai') = 1, 'an ai row is stored';

  begin
    insert into support_chat_messages (chat_id, sender, body) values (chat, 'bot', 'nope');
    raise exception 'sender bot was accepted';
  exception when check_violation then null;
  end;

  begin
    insert into support_chat_messages (chat_id, sender, body, staff_name) values (chat, 'ai', 'nope', 'Claude');
    raise exception 'an ai message took a staff_name';
  exception when check_violation then null;
  end;

  update support_chats set handler = 'ai' where id = chat;
  assert (select handler from support_chats where id = chat) = 'ai', 'handler takes ai';

  begin
    update support_chats set handler = 'staff' where id = chat;
    raise exception 'handler staff was accepted';
  exception when check_violation then null;
  end;

  begin
    update support_chats set handler = null where id = chat;
    raise exception 'handler null was accepted';
  exception when not_null_violation then null;
  end;
end $$;

rollback;
select 'chat slice 03 ok';
