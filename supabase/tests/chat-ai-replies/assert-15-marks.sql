-- Website chat slice 15 (PRD-chat-ai-replies): the customer's "Not helpful"
-- and Staff's /wrong marks on an AI reply
-- (20261218150000_support_chat_ai_marks.sql).
--
-- Run from the repository root against a throwaway local database with every
-- migration applied (never production). It prints `chat slice 15 ok`.
-- ./scripts/check-chat-marks-sql.sh does all of it. Everything runs in one
-- transaction that is rolled back.

\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;

do $$
declare col text;
begin
  foreach col in array array['ai_customer_mark', 'ai_staff_mark', 'ai_marked_at'] loop
    assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'support_chat_messages' and column_name = col),
      format('support_chat_messages.%s exists', col);
    assert not has_column_privilege('anon', 'public.support_chat_messages', col, 'select'), format('anon cannot read %s', col);
    assert not has_column_privilege('authenticated', 'public.support_chat_messages', col, 'select'), format('authenticated cannot read %s', col);
    assert not has_column_privilege('anon', 'public.support_chat_messages', col, 'update'), format('anon cannot write %s', col);
    assert not has_column_privilege('authenticated', 'public.support_chat_messages', col, 'update'), format('authenticated cannot write %s', col);
    assert has_column_privilege('service_role', 'public.support_chat_messages', col, 'update'), format('service_role writes %s', col);
  end loop;
  assert (select relrowsecurity from pg_class where oid = 'public.support_chat_messages'::regclass), 'support_chat_messages keeps RLS on';
  assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'support_chat_messages'), 'no policy: server-only';
end $$;

create temp table t (chat uuid);
grant all on t to service_role;
insert into t values (gen_random_uuid());
insert into support_chats (id, token_hash, email, status, preview, handler)
select chat, repeat('0', 64), 'a@assertchat15.test', 'open', 'Hi', 'ai' from t;
insert into support_chat_messages (chat_id, sender, body) select chat, 'customer', 'Which size?' from t;
insert into support_chat_messages (chat_id, sender, body, ai_expert, ai_model)
select chat, 'ai', 'Try the Mpillow Basic.', 'general', 'claude-opus-5-5' from t;
insert into support_chat_messages (chat_id, sender, body, ai_expert)
select chat, 'ai', 'A Fixed reply.', 'fixed:health' from t;
insert into support_chat_messages (chat_id, sender, body, staff_name) select chat, 'staff', 'Hello', 'Darren' from t;

set local role service_role;

do $$
declare c uuid := (select chat from t);
        model_id bigint := (select id from support_chat_messages where chat_id = (select chat from t) and sender = 'ai' and ai_model is not null);
        n int;
begin
  -- the route's write: once, then nothing
  update support_chat_messages set ai_customer_mark = 'unhelpful', ai_marked_at = now()
   where id = model_id and chat_id = c and sender = 'ai' and ai_model is not null and ai_customer_mark is null;
  get diagnostics n = row_count;
  assert n = 1, 'the first customer mark lands';
  update support_chat_messages set ai_customer_mark = 'unhelpful', ai_marked_at = now()
   where id = model_id and chat_id = c and sender = 'ai' and ai_model is not null and ai_customer_mark is null;
  get diagnostics n = row_count;
  assert n = 0, 'a second customer mark changes nothing';
  update support_chat_messages set ai_staff_mark = 'wrong', ai_marked_at = now() where id = model_id and ai_staff_mark is null;
  assert (select ai_customer_mark = 'unhelpful' and ai_staff_mark = 'wrong' and ai_marked_at is not null
            from support_chat_messages where id = model_id), 'both marks sit on the one ai row';

  update support_chat_messages set ai_staff_mark = 'wrong', ai_marked_at = now() where chat_id = c and ai_expert = 'fixed:health';
  assert (select ai_staff_mark = 'wrong' from support_chat_messages where chat_id = c and ai_expert = 'fixed:health'),
    'Staff may mark a Fixed reply wrong';

  begin
    update support_chat_messages set ai_customer_mark = 'unhelpful', ai_marked_at = now() where chat_id = c and sender = 'customer';
    raise exception 'a customer mark on a customer row was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set ai_staff_mark = 'wrong', ai_marked_at = now() where chat_id = c and sender = 'customer';
    raise exception 'a staff mark on a customer row was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set ai_staff_mark = 'wrong', ai_marked_at = now() where chat_id = c and sender = 'staff';
    raise exception 'a staff mark on a staff row was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set ai_marked_at = now() where chat_id = c and sender = 'customer';
    raise exception 'ai_marked_at on a customer row was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set ai_customer_mark = 'unhelpful' where chat_id = c and ai_expert = 'fixed:health';
    raise exception 'a customer mark on a Fixed reply was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set ai_customer_mark = 'wrong' where id = model_id;
    raise exception 'a customer mark other than unhelpful was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set ai_staff_mark = 'unhelpful' where id = model_id;
    raise exception 'a staff mark other than wrong was accepted';
  exception when check_violation then null;
  end;
  begin
    update support_chat_messages set ai_marked_at = null where id = model_id;
    raise exception 'a mark without ai_marked_at was accepted';
  exception when check_violation then null;
  end;

  delete from support_chats where id = c;
  assert not exists (select 1 from support_chat_messages where id = model_id), 'a chat delete removes its marks';
end $$;

reset role;
rollback;

select 'chat slice 15 ok';
