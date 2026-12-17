-- AI replies in the Website chat (PRD-chat-ai-replies slice 06, ADR 0068;
-- CONTEXT.md, "Website chat").
--
-- support_chats:
--   ai_pending_message_id / ai_pending_at  the customer message an AI reply is
--     being written for, and since when. A newer customer message overwrites
--     both, so a slower job for an older message finds its id gone and its
--     reply is discarded. Both set or both null.
--   handoff_reason / handed_off_at  why and when the chat moved from the AI to
--     the team (a Handoff). Both set or both null, and only on a `team` chat.
--     The one list of reasons is the PRD's; a model may pick six of them, code
--     sets the rest.
--   handoff_detail  the Checker rule a discarded reply broke (for the figures).
--     Never personal data.
--
-- support_chat_messages: an `ai` row records which step wrote it (ai_expert:
-- `general` here, `fixed:<flag>` for a Fixed reply), the model and the tokens
-- (input = uncached + cache read + cache write). Null on every other sender.
-- A Fixed reply has ai_expert and null model and tokens.
--
-- support_chat_mark_ai_pending: a customer message stored in an open `ai`
-- chat sets the pending pair in the same statement, so a chat whose reply job
-- never starts (the function died, after() never ran, the claim errored)
-- still has a pending pair the stale sweep finds. The reply job only checks
-- it.
--
-- insert_ai_reply is the only way an AI reply is stored. It locks the chat
-- row and inserts only while the chat is still the AI's, open, still waiting
-- for this message's answer, holds no Team reply and is not full, so no AI
-- reply lands after the team took the chat or replied in it (even when that
-- reply's Handoff write failed), or after the chat ended. Every Handoff is a conditional update of
-- the same row (`… where handler = 'ai'`), so it waits for, or is waited on
-- by, this lock. With p_handoff_reason (the health Fixed reply) the same
-- statement also hands the chat to the team, so a Fixed reply that tells the
-- customer the team was asked never stays in an AI chat. Server-only: execute
-- for service_role alone.
--
-- Idempotent.

alter table public.support_chats
  add column if not exists ai_pending_message_id bigint,
  add column if not exists ai_pending_at timestamptz,
  add column if not exists handoff_reason text,
  add column if not exists handed_off_at timestamptz,
  add column if not exists handoff_detail text;

alter table public.support_chats drop constraint if exists support_chats_handoff_reason_check;
alter table public.support_chats
  add constraint support_chats_handoff_reason_check check (
    handoff_reason in (
      'customer_asked', 'staff_replied', 'switched_off', 'cap_reached', 'failed', 'outside_knowledge',
      'needs_action', 'customer_upset', 'order_check', 'health_question', 'privacy_request', 'distress',
      'other_language', 'other'
    )
  );

alter table public.support_chats drop constraint if exists support_chats_ai_pending_pair;
alter table public.support_chats
  add constraint support_chats_ai_pending_pair check ((ai_pending_message_id is null) = (ai_pending_at is null));

alter table public.support_chats drop constraint if exists support_chats_handoff_pair;
alter table public.support_chats
  add constraint support_chats_handoff_pair check ((handoff_reason is null) = (handed_off_at is null));

alter table public.support_chats drop constraint if exists support_chats_handoff_on_team;
alter table public.support_chats
  add constraint support_chats_handoff_on_team check (handoff_reason is null or handler = 'team');

alter table public.support_chats drop constraint if exists support_chats_handoff_detail_length;
alter table public.support_chats
  add constraint support_chats_handoff_detail_length check (handoff_detail is null or char_length(handoff_detail) <= 40);

create index if not exists support_chats_ai_pending_idx
  on public.support_chats (ai_pending_at)
  where ai_pending_at is not null;

alter table public.support_chat_messages
  add column if not exists ai_expert text,
  add column if not exists ai_model text,
  add column if not exists ai_input_tokens integer,
  add column if not exists ai_output_tokens integer;

alter table public.support_chat_messages drop constraint if exists support_chat_messages_ai_tokens_check;
alter table public.support_chat_messages
  add constraint support_chat_messages_ai_tokens_check
  check ((ai_input_tokens is null or ai_input_tokens >= 0) and (ai_output_tokens is null or ai_output_tokens >= 0));

alter table public.support_chat_messages drop constraint if exists support_chat_messages_ai_fields;
alter table public.support_chat_messages
  add constraint support_chat_messages_ai_fields check (
    sender = 'ai'
    or (ai_expert is null and ai_model is null and ai_input_tokens is null and ai_output_tokens is null)
  );

create index if not exists support_chat_messages_ai_created_idx
  on public.support_chat_messages (created_at)
  where sender = 'ai';

create or replace function public.support_chat_mark_ai_pending()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update support_chats
     set ai_pending_message_id = new.id, ai_pending_at = now()
   where id = new.chat_id
     and handler = 'ai'
     and status = 'open';
  return new;
end;
$$;

revoke all on function public.support_chat_mark_ai_pending() from public;
revoke all on function public.support_chat_mark_ai_pending() from anon, authenticated;

drop trigger if exists support_chat_messages_mark_ai_pending on public.support_chat_messages;
create trigger support_chat_messages_mark_ai_pending
  after insert on public.support_chat_messages
  for each row
  when (new.sender = 'customer')
  execute function public.support_chat_mark_ai_pending();

drop function if exists public.insert_ai_reply(uuid, bigint, text, text, text, int, int);

create or replace function public.insert_ai_reply(
  p_chat_id uuid,
  p_answers bigint,
  p_body text,
  p_expert text,
  p_model text,
  p_in int,
  p_out int,
  p_handoff_reason text default null,
  p_handoff_detail text default null
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat support_chats%rowtype;
  v_id bigint;
begin
  select * into v_chat from support_chats where id = p_chat_id for update;
  if not found
     or p_answers is null
     or v_chat.handler <> 'ai'
     or v_chat.status <> 'open'
     or v_chat.ai_pending_message_id is distinct from p_answers
     or exists (select 1 from support_chat_messages where chat_id = p_chat_id and sender = 'staff')
     or (select count(*) from support_chat_messages where chat_id = p_chat_id) >= 200 then
    return null;
  end if;

  insert into support_chat_messages (chat_id, sender, body, ai_expert, ai_model, ai_input_tokens, ai_output_tokens)
  values (p_chat_id, 'ai', p_body, p_expert, p_model, p_in, p_out)
  returning id into v_id;

  update support_chats
     set last_message_at = now(),
         ai_pending_message_id = null,
         ai_pending_at = null,
         handler = case when p_handoff_reason is null then handler else 'team' end,
         handoff_reason = coalesce(p_handoff_reason, handoff_reason),
         handed_off_at = case when p_handoff_reason is null then handed_off_at else now() end,
         handoff_detail = case when p_handoff_reason is null then handoff_detail else p_handoff_detail end
   where id = p_chat_id;

  return v_id;
end;
$$;

revoke all on function public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text) from public;
revoke all on function public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text) from anon, authenticated;
grant execute on function public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text) to service_role;
