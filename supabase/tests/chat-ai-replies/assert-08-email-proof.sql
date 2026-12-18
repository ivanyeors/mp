-- Website chat slice 08 (PRD-chat-ai-replies; ADR 0068): when the chat's
-- email was last proven (20261218100000_support_chat_email_proof.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied (never production). It prints `chat slice 08 ok`.
-- ./scripts/check-chat-email-proof-sql.sh does all of it, the migration twice.
-- Everything runs in one transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
begin
  assert (select data_type from information_schema.columns
           where table_schema = 'public' and table_name = 'support_chats' and column_name = 'email_proven_at')
         = 'timestamp with time zone', 'email_proven_at is a timestamptz';
  assert (select is_nullable from information_schema.columns
           where table_schema = 'public' and table_name = 'support_chats' and column_name = 'email_proven_at') = 'YES',
    'email_proven_at is nullable: a start from a saved token proves nothing';
  assert (select column_default from information_schema.columns
           where table_schema = 'public' and table_name = 'support_chats' and column_name = 'email_proven_at') is null,
    'email_proven_at has no default: only startChat sets it';
  assert (select relrowsecurity from pg_class where oid = 'public.support_chats'::regclass), 'support_chats keeps RLS on';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'support_chats'),
    'support_chats has no policy: server-only';
  assert not has_column_privilege('anon', 'public.support_chats', 'email_proven_at', 'select'), 'anon cannot read email_proven_at';
  assert not has_column_privilege('authenticated', 'public.support_chats', 'email_proven_at', 'select'), 'authenticated cannot read email_proven_at';
  assert not has_column_privilege('anon', 'public.support_chats', 'email_proven_at', 'update'), 'anon cannot write email_proven_at';
  assert not has_column_privilege('authenticated', 'public.support_chats', 'email_proven_at', 'update'), 'authenticated cannot write email_proven_at';
  assert has_column_privilege('service_role', 'public.support_chats', 'email_proven_at', 'update'), 'service_role writes email_proven_at';
  assert not has_column_privilege('authenticated', 'public.support_chats', 'customer_id', 'select'), 'authenticated still cannot read customer_id';
end $$;

insert into support_chats (id, token_hash, email, preview)
values ('08080808-0000-4000-8000-0000000000c1', repeat('a', 64), 'ann@assertchat08.test', 'Where is my order?');

insert into support_chats (id, token_hash, email, preview, email_proven_at)
values ('08080808-0000-4000-8000-0000000000c2', repeat('b', 64), 'ann@assertchat08.test', 'Where is my order?', now());

do $$
begin
  assert (select email_proven_at from support_chats where id = '08080808-0000-4000-8000-0000000000c1') is null,
    'a chat started without proof stores null';
  assert (select email_proven_at from support_chats where id = '08080808-0000-4000-8000-0000000000c2') is not null,
    'a proven start stores its time';
end $$;

rollback;
select 'chat slice 08 ok';
