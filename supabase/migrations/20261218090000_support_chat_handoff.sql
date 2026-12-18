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
--
-- Columns only: nothing reads or writes them until the code deploys, so the
-- migration is safe to apply first. Idempotent.

alter table public.support_chats
  add column if not exists handoff_summary text,
  add column if not exists handoff_telegram_message_id bigint,
  add column if not exists handoff_posted_at timestamptz,
  add column if not exists handoff_notice_claimed_at timestamptz,
  add column if not exists handoff_reminded_at timestamptz;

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
