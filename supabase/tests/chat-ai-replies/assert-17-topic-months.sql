-- Website chat slice 17 (PRD-chat-ai-replies): monthly Chat topic and Flag
-- figures (20261218170000_support_chat_topic_months.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied (never production). It prints `chat slice 17 ok`.
-- ./scripts/check-chat-topic-months-sql.sh does all of it. Everything runs in
-- one transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
begin
  assert (select relrowsecurity from pg_class where oid = 'public.support_chat_topic_months'::regclass), 'RLS is on';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'support_chat_topic_months'), 'no policy: server-only';
  assert not has_table_privilege('anon', 'public.support_chat_topic_months', 'select'), 'anon cannot select';
  assert not has_table_privilege('authenticated', 'public.support_chat_topic_months', 'select'), 'authenticated cannot select';
  assert not has_table_privilege('anon', 'public.support_chat_topic_months', 'insert'), 'anon cannot insert';
  assert not has_table_privilege('authenticated', 'public.support_chat_topic_months', 'update'), 'authenticated cannot update';
  assert has_table_privilege('service_role', 'public.support_chat_topic_months', 'insert'), 'service_role writes';
  assert not exists (
    select 1 from pg_constraint where conrelid = 'public.support_chat_topic_months'::regclass and contype = 'f'
  ), 'no foreign key: the rows outlive the chats';
  assert obj_description('public.support_chat_topic_months'::regclass, 'pg_class') ilike '%counts only%kept%', 'the table says it holds counts only and is kept';
end $$;

create temp table t (chat uuid);
grant all on t to service_role;
insert into t values (gen_random_uuid());
insert into support_chats (id, token_hash, email, status, preview, handler)
select chat, repeat('0', 64), 'a@assertchat17.test', 'open', 'Hi', 'ai' from t;
insert into support_chat_messages (chat_id, sender, body, topics) select chat, 'customer', 'How long is delivery?', '{delivery}' from t;

set local role service_role;

do $$
declare c uuid := (select chat from t);
begin
  insert into support_chat_topic_months (month, kind, key, messages, chats) values
    ('2026-11-01', 'topic', 'delivery', 4, 3),
    ('2026-11-01', 'flag', 'health', 1, 1),
    ('2026-11-01', 'total', 'customer_messages', 7, 5),
    ('2026-11-01', 'total', 'tagged', 4, 4);

  insert into support_chat_topic_months (month, kind, key, messages, chats) values ('2026-11-01', 'topic', 'delivery', 5, 3)
    on conflict (month, kind, key) do update set messages = excluded.messages, chats = excluded.chats, updated_at = now();
  assert (select messages from support_chat_topic_months where month = '2026-11-01' and kind = 'topic' and key = 'delivery') = 5,
    'an upsert on (month, kind, key) replaces the count';

  begin
    insert into support_chat_topic_months (month, kind, key, messages, chats) values ('2026-11-01', 'theme', 'delivery', 1, 1);
    raise exception 'a kind outside the list was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_topic_months (month, kind, key, messages, chats) values ('2026-11-01', 'topic', '', 1, 1);
    raise exception 'an empty key was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_topic_months (month, kind, key, messages, chats) values ('2026-11-01', 'topic', repeat('x', 41), 1, 1);
    raise exception 'a 41-character key was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_topic_months (month, kind, key, messages, chats) values ('2026-11-01', 'topic', 'prices', -1, 0);
    raise exception 'a negative count was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_topic_months (month, kind, key, messages, chats) values ('2026-11-02', 'topic', 'prices', 1, 1);
    raise exception 'a month that is not a first day was accepted';
  exception when check_violation then null;
  end;

  delete from support_chats where id = c;
  assert not exists (select 1 from support_chat_messages where chat_id = c), 'the chat and its messages are gone';
  assert (select count(*) from support_chat_topic_months where month = '2026-11-01') = 4, 'deleting a chat leaves the monthly rows';
end $$;

reset role;

set local role anon;
do $$
begin
  perform 1 from public.support_chat_topic_months;
  raise exception 'anon could select';
exception when insufficient_privilege then null;
end $$;
reset role;

set local role authenticated;
do $$
begin
  perform 1 from public.support_chat_topic_months;
  raise exception 'authenticated could select';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;

select 'chat slice 17 ok';
