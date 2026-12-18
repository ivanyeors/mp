-- Website chat slice 18 (PRD-chat-ai-replies): monthly Themes of the `other`
-- Generic questions (20261218190000_support_chat_theme_months.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied (never production). It prints `chat slice 18 ok`.
-- ./scripts/check-chat-theme-months-sql.sh does all of it. Everything runs in
-- one transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
begin
  assert (select relrowsecurity from pg_class where oid = 'public.support_chat_theme_months'::regclass), 'RLS is on';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'support_chat_theme_months'), 'no policy: server-only';
  assert not has_table_privilege('anon', 'public.support_chat_theme_months', 'select'), 'anon cannot select';
  assert not has_table_privilege('authenticated', 'public.support_chat_theme_months', 'select'), 'authenticated cannot select';
  assert not has_table_privilege('anon', 'public.support_chat_theme_months', 'insert'), 'anon cannot insert';
  assert not has_table_privilege('authenticated', 'public.support_chat_theme_months', 'update'), 'authenticated cannot update';
  assert has_table_privilege('service_role', 'public.support_chat_theme_months', 'insert'), 'service_role writes';
  assert not exists (
    select 1 from pg_constraint where conrelid = 'public.support_chat_theme_months'::regclass and contype = 'f'
  ), 'no foreign key: the rows outlive the chats';
  assert (
    select array_agg(column_name::text order by column_name::text) from information_schema.columns
    where table_schema = 'public' and table_name = 'support_chat_theme_months'
  ) = array['customers', 'grouped_at', 'month', 'questions', 'sampled', 'themes'], 'no column for a question, chat id or email';
end $$;

create temp table t (chat uuid);
grant all on t to service_role;
insert into t values (gen_random_uuid());
insert into support_chats (id, token_hash, email, status, preview, handler)
select chat, repeat('0', 64), 'a@assertchat18.test', 'open', 'Hi', 'ai' from t;
insert into support_chat_messages (chat_id, sender, body, topics, generic_question)
select chat, 'customer', 'Do you sell pillow sprays?', '{other}', 'Do you sell pillow sprays?' from t;

set local role service_role;

do $$
declare c uuid := (select chat from t);
begin
  insert into support_chat_theme_months (month, questions, customers, sampled, themes) values
    ('2026-11-01', 12, 9, false, '[{"name":"Pillow sprays","description":"Whether the shop sells pillow sprays.","customers":5,"questions":6}]');

  insert into support_chat_theme_months (month, questions, customers, themes) values ('2026-11-01', 1, 1, '[]')
    on conflict (month) do nothing;
  assert (select questions from support_chat_theme_months where month = '2026-11-01') = 12,
    'on conflict do nothing keeps the month as first grouped';

  begin
    insert into support_chat_theme_months (month, questions, customers) values ('2026-11-01', 1, 1);
    raise exception 'a second row for the same month was accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into support_chat_theme_months (month, questions, customers) values ('2026-10-02', 1, 1);
    raise exception 'a month that is not a first day was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_theme_months (month, questions, customers) values ('2026-10-01', -1, 0);
    raise exception 'a negative count was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_theme_months (month, questions, customers, themes) values ('2026-10-01', 1, 1, '{"name":"x"}');
    raise exception 'themes that are not an array were accepted';
  exception when check_violation then null;
  end;
  begin
    insert into support_chat_theme_months (month, questions, customers, themes)
    values ('2026-10-01', 1, 1, (select jsonb_agg(jsonb_build_object('name', i)) from generate_series(1, 16) i));
    raise exception 'sixteen themes were accepted';
  exception when check_violation then null;
  end;

  delete from support_chats where id = c;
  assert not exists (select 1 from support_chat_messages where chat_id = c), 'the chat and its messages are gone';
  assert (select count(*) from support_chat_theme_months where month = '2026-11-01') = 1, 'deleting the month''s chats leaves the row';
end $$;

reset role;

set local role anon;
do $$
begin
  perform 1 from public.support_chat_theme_months;
  raise exception 'anon could select';
exception when insufficient_privilege then null;
end $$;
reset role;

set local role authenticated;
do $$
begin
  perform 1 from public.support_chat_theme_months;
  raise exception 'authenticated could select';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;

select 'chat slice 18 ok';
