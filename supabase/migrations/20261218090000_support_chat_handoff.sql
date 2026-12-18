-- The Handoff notice to the team in Telegram (PRD-chat-ai-replies slice 07,
-- ADR 0068; CONTEXT.md, "Website chat").
--
-- support_chats:
--   handoff_summary  the AI's summary when it called hand_off, cleaned before
--     it is stored (no links, card numbers and NRICs masked, at most 500
--     characters; the check allows 600). Written from the customer's words,
--     so the notice labels it unverified. Deleted with the chat.
--   handoff_telegram_message_id  the 🙋 notice's Telegram id, so a staff
--     reply to it finds the chat. Unique where set.
--   handoff_posted_at  set only when Telegram accepted the notice. Null on a
--     Handoff means the customer is told to use WhatsApp after 60 seconds and
--     the notice is retried (poll, leave, daily job).
--   handoff_notice_claimed_at  a short lease taken before posting, so two
--     retries at once post the notice once. A poster that dies leaves it to
--     expire.
--   handoff_reminded_at  when "Still waiting" was posted under the notice.
--   team_replied_at  the latest Team reply. Once set, no notice is owed and
--     the customer is never told the team could not be reached.
--
-- support_chat_telegram_notes: the bot's other messages a staff member may
-- reply to ("Still waiting", "Customer is back", the morning list), by their
-- Telegram id. Only ids Telegram returned to the bot are stored, so a reply
-- to one finds its chat; the morning list (many chats) has no chat. Deleted
-- with the chat. Server-only: RLS on, no policy.
--
-- insert_ai_reply gains p_handoff_summary, so the AI's Handoff reason and
-- summary are one write. The nine-argument version is dropped; the new
-- argument has a default, so the code before this slice, which names the
-- other nine, still calls it.
--
-- Safe to apply before the code deploys: new columns and a new table nothing
-- reads yet, and a function the old code calls unchanged. Idempotent.

alter table public.support_chats
  add column if not exists handoff_summary text,
  add column if not exists handoff_telegram_message_id bigint,
  add column if not exists handoff_posted_at timestamptz,
  add column if not exists handoff_notice_claimed_at timestamptz,
  add column if not exists handoff_reminded_at timestamptz,
  add column if not exists team_replied_at timestamptz;

alter table public.support_chats drop constraint if exists support_chats_handoff_summary_length;
alter table public.support_chats
  add constraint support_chats_handoff_summary_length check (handoff_summary is null or char_length(handoff_summary) <= 600);

alter table public.support_chats drop constraint if exists support_chats_handoff_posted_pair;
alter table public.support_chats
  add constraint support_chats_handoff_posted_pair
  check ((handoff_posted_at is null) = (handoff_telegram_message_id is null));

alter table public.support_chats drop constraint if exists support_chats_handoff_notice_on_handoff;
alter table public.support_chats
  add constraint support_chats_handoff_notice_on_handoff
  check (handed_off_at is not null or (handoff_posted_at is null and handoff_summary is null and handoff_reminded_at is null));

create unique index if not exists support_chats_handoff_telegram_message_id_key
  on public.support_chats (handoff_telegram_message_id)
  where handoff_telegram_message_id is not null;

create index if not exists support_chats_handoff_unposted_idx
  on public.support_chats (handed_off_at)
  where handed_off_at is not null and handoff_posted_at is null;

create table if not exists public.support_chat_telegram_notes (
  telegram_message_id bigint primary key,
  chat_id uuid references public.support_chats (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now(),
  constraint support_chat_telegram_notes_kind check (kind in ('reminder', 'customer_back', 'morning_list')),
  constraint support_chat_telegram_notes_chat check ((kind = 'morning_list') = (chat_id is null))
);
create index if not exists support_chat_telegram_notes_chat_idx on public.support_chat_telegram_notes (chat_id);
alter table public.support_chat_telegram_notes enable row level security;
revoke all on public.support_chat_telegram_notes from anon, authenticated;

drop function if exists public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text);

create or replace function public.insert_ai_reply(
  p_chat_id uuid,
  p_answers bigint,
  p_body text,
  p_expert text,
  p_model text,
  p_in int,
  p_out int,
  p_handoff_reason text default null,
  p_handoff_detail text default null,
  p_handoff_summary text default null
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
         handoff_detail = case when p_handoff_reason is null then handoff_detail else p_handoff_detail end,
         handoff_summary = case when p_handoff_reason is null then handoff_summary else p_handoff_summary end
   where id = p_chat_id;

  return v_id;
end;
$$;

revoke all on function public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text) from public;
revoke all on function public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text) from anon, authenticated;
grant execute on function public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text) to service_role;
