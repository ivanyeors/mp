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

  assert not has_function_privilege('anon', 'public.support_chat_ai_testers_valid(text[])', 'execute'), 'anon cannot call the check';

  assert has_function_privilege('service_role', 'public.support_chat_ai_testers_valid(text[])', 'execute'),
    'service_role can call the check';
  assert has_table_privilege('service_role', 'public.support_chat_ai_testers', 'select, insert, update'),
    'service_role can read and write the list';
end $$;

-- The app writes the list as service_role: the check constraint's function
-- runs as that role, so this upsert fails unless service_role may execute it.
set local role service_role;
insert into support_chat_ai_testers (emails) values (array['owner@assertchat04.test', 'tester@assertchat04.test'])
  on conflict (id) do update set emails = excluded.emails, updated_at = now();
insert into support_chat_ai_testers (emails) values (array['new@assertchat04.test'])
  on conflict (id) do update set emails = excluded.emails, updated_at = now();
do $$
begin
  assert (select emails from support_chat_ai_testers) = array['new@assertchat04.test'], 'one upsert replaces the whole list, as service_role';
  assert (select count(*) from support_chat_ai_testers) = 1, 'one row';
end $$;
reset role;

do $$
begin

  begin
    insert into support_chat_ai_testers (id, emails) values (false, '{}');
    raise exception 'a second row was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_ai_testers set emails = array['Owner@AssertChat04.test'];
    raise exception 'a mixed-case email was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_ai_testers set emails = array[' tester@assertchat04.test'];
    raise exception 'an untrimmed email was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_ai_testers set emails = array[null::text];
    raise exception 'a null email was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_ai_testers set emails = array[repeat('a', 310) || '@example.com'];
    raise exception 'an email over 320 characters was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_ai_testers set emails = (select array_agg('t' || g || '@assertchat04.test') from generate_series(1, 21) g);
    raise exception '21 emails were accepted';
  exception when check_violation then null;
  end;
end $$;

rollback;
select 'chat slice 04 ok';
