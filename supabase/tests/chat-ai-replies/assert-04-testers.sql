-- Website chat slice 04 (PRD-chat-ai-replies; ADR 0068): the testing emails
-- live in a server-only table (20261217170000_support_chat_ai_testers.sql).
--
-- Run from the repository root against a database with every migration
-- applied (a throwaway local one, never production). It prints one line,
-- `chat slice 04 ok`. ./scripts/check-chat-ai-testers-sql.sh does all of it.
-- Everything runs in one transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
begin
  assert (select relrowsecurity from pg_class where oid = 'public.support_chat_ai_testers'::regclass),
    'RLS is on';
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = 'support_chat_ai_testers') = 0,
    'no policy';
  assert (select count(*) from information_schema.role_table_grants
           where table_schema = 'public' and table_name = 'support_chat_ai_testers'
             and grantee in ('anon', 'authenticated')) = 0,
    'nothing granted to anon or authenticated';
  assert not has_table_privilege('anon', 'public.support_chat_ai_testers', 'select'), 'anon cannot read';
  assert not has_table_privilege('authenticated', 'public.support_chat_ai_testers', 'select'), 'authenticated cannot read';
  assert (select count(*) from site_settings where key = 'support_chat_ai_test_emails') = 0,
    'no testing emails in site_settings';

  insert into support_chat_ai_testers (email) values ('owner@assertchat04.test');
  begin
    insert into support_chat_ai_testers (email) values ('Owner@AssertChat04.test');
    raise exception 'a mixed-case email was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_ai_testers (email) values (' tester@assertchat04.test');
    raise exception 'an untrimmed email was accepted';
  exception when check_violation then null;
  end;
end $$;

rollback;
select 'chat slice 04 ok';
