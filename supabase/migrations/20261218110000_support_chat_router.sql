-- The Router, Flags and Chat topics of the Website chat (PRD-chat-ai-replies
-- slice 12, ADR 0068; CONTEXT.md, "Website chat": Router, Flag, Chat topic,
-- Generic question).
--
-- support_chats:
--   ai_intent  the Router's one sentence on what the customer wants, for
--     Staff (the Handoff notice shows it as "Asked about", marked as written
--     by the AI). Replaced on each message, never counted. At most 500
--     characters.
--   ai_router_input_tokens, ai_router_output_tokens  the Router's tokens,
--     summed per chat, costed under the Router's model.
--   handoff_expert  the Expert whose part handed the chat off (slices 13 and
--     14 fill and count it). Null until then.
--
-- support_chat_messages:
--   topics  one or two Chat topic ids (lib/support/chat-topics.ts), on a
--     customer message the Router answered and that raised no Flag. The
--     database holds the id as text and does not check the value, so adding
--     a topic is a code change only.
--   generic_question  the question restated with no personal details, kept
--     only when the topics include 'other'. The checks below are a backstop
--     under cleanGenericQuestion in code, not a second list of rules.
--   Both are written once (`... where topics is null`) and deleted with the
--   chat (support_chat_messages.chat_id is on delete cascade).
--
-- support_chat_mark_ai_pending (slice 06's trigger) also clears ai_intent,
-- so it only ever holds the latest customer message's intent.
--
-- record_chat_route adds the Router's tokens to the chat and stores its
-- intent while the chat is still the AI's and still waiting for that
-- message, in one statement, so two jobs never lose a sum.
--
-- Server-only, as both tables already are: RLS on, no policy, nothing granted
-- to anon or authenticated. Safe to apply before the code deploys: nullable
-- columns nothing reads yet. Idempotent.

alter table public.support_chats
  add column if not exists ai_intent text,
  add column if not exists ai_router_input_tokens integer not null default 0,
  add column if not exists ai_router_output_tokens integer not null default 0,
  add column if not exists handoff_expert text;

alter table public.support_chats drop constraint if exists support_chats_ai_intent_length;
alter table public.support_chats
  add constraint support_chats_ai_intent_length check (ai_intent is null or char_length(ai_intent) between 1 and 500);

alter table public.support_chats drop constraint if exists support_chats_ai_router_tokens_check;
alter table public.support_chats
  add constraint support_chats_ai_router_tokens_check check (ai_router_input_tokens >= 0 and ai_router_output_tokens >= 0);

alter table public.support_chats drop constraint if exists support_chats_handoff_expert_check;
alter table public.support_chats
  add constraint support_chats_handoff_expert_check
  check (handoff_expert is null or (handed_off_at is not null and char_length(handoff_expert) between 1 and 40));

alter table public.support_chat_messages
  add column if not exists topics text[],
  add column if not exists generic_question text;

alter table public.support_chat_messages drop constraint if exists support_chat_messages_topics_on_customer;
alter table public.support_chat_messages
  add constraint support_chat_messages_topics_on_customer
  check (sender = 'customer' or (topics is null and generic_question is null));

-- A check that is null passes, so null ids, a null list and 'other' = any(...)
-- are each spelled out to be true or false, never null.
alter table public.support_chat_messages drop constraint if exists support_chat_messages_topics_count;
alter table public.support_chat_messages
  add constraint support_chat_messages_topics_count
  check (
    topics is null
    or (array_ndims(topics) = 1
        and cardinality(topics) between 1 and 2
        and array_position(topics, null) is null
        and (cardinality(topics) = 1 or topics[1] <> topics[2]))
  );

alter table public.support_chat_messages drop constraint if exists support_chat_messages_generic_question_check;
alter table public.support_chat_messages
  add constraint support_chat_messages_generic_question_check
  check (
    generic_question is null
    or (topics is not null
        and coalesce('other' = any(topics), false)
        and generic_question ~ '[^[:space:]]'
        and char_length(generic_question) between 1 and 150
        and generic_question !~ '[0-9]{4}'
        and generic_question !~ '@')
  );

create index if not exists support_chat_messages_topics_created_idx
  on public.support_chat_messages (created_at)
  where topics is not null;

alter table public.support_chats enable row level security;
revoke all on public.support_chats from anon, authenticated;
alter table public.support_chat_messages enable row level security;
revoke all on public.support_chat_messages from anon, authenticated;

-- slice 06's trigger, now also clearing ai_intent in the write that marks a
-- new customer message pending: the Handoff notice never shows the intent
-- of a message before the one handed off (a Router failure or a gate leaves
-- it unset).
create or replace function public.support_chat_mark_ai_pending()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update support_chats
     set ai_pending_message_id = new.id, ai_pending_at = now(), ai_intent = null
   where id = new.chat_id
     and handler = 'ai'
     and status = 'open';
  return new;
end;
$$;

revoke all on function public.support_chat_mark_ai_pending() from public;
revoke all on function public.support_chat_mark_ai_pending() from anon, authenticated;

create or replace function public.record_chat_route(
  p_chat_id uuid,
  p_answers bigint,
  p_intent text,
  p_in int,
  p_out int
) returns void
language sql
set search_path = public
as $$
  update support_chats
     set ai_router_input_tokens = ai_router_input_tokens + greatest(coalesce(p_in, 0), 0),
         ai_router_output_tokens = ai_router_output_tokens + greatest(coalesce(p_out, 0), 0),
         ai_intent = case
           when nullif(btrim(p_intent), '') is not null
            and handler = 'ai' and status = 'open' and ai_pending_message_id = p_answers
             then left(btrim(p_intent), 500)
           else ai_intent
         end
   where id = p_chat_id;
$$;

revoke all on function public.record_chat_route(uuid, bigint, text, int, int) from public, anon, authenticated;
grant execute on function public.record_chat_route(uuid, bigint, text, int, int) to service_role;
