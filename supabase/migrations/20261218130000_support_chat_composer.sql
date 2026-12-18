-- Two-part replies and the Composer of the Website chat (PRD-chat-ai-replies
-- slice 16, ADR 0068; CONTEXT.md, "Website chat": Composer, Expert).
--
-- support_chat_messages:
--   ai_note  a note on how an `ai` row was written. One value so far:
--     'composer_fallback', when the Composer's merged reply failed, timed out,
--     refused or broke a Checker rule (no_new_facts among them), so the row
--     holds the two checked answers one under the other. The Expert figures
--     show the share of two-part replies that fell back. Null otherwise, and
--     on every row that is not `ai`.
--   ai_expert keeps no check: a two-part reply stores both Expert ids joined
--     by '+' ('orders+product'), which it always allowed.
--
-- support_chats.handoff_detail: up to 200 characters, not 40. When one part
--   of a two-part message is answered and the other is not, the detail names
--   the open part for the team: '<why>; open: <the part's question>', the
--   question cleaned as the Handoff summary is (links, web addresses, card
--   numbers and NRICs removed). The Handoff notice shows it as "Still to
--   answer"; the figures read the Checker rule before "; open: ".
--
-- Server-only, as both tables already are: RLS on, no policy, nothing granted
-- to anon or authenticated. Safe to apply before the code deploys: a nullable
-- column nothing reads yet and a wider limit. Idempotent.

alter table public.support_chat_messages
  add column if not exists ai_note text;

alter table public.support_chat_messages drop constraint if exists support_chat_messages_ai_note_check;
alter table public.support_chat_messages
  add constraint support_chat_messages_ai_note_check
  check (ai_note is null or (sender = 'ai' and ai_note in ('composer_fallback')));

alter table public.support_chats drop constraint if exists support_chats_handoff_detail_length;
alter table public.support_chats
  add constraint support_chats_handoff_detail_length check (handoff_detail is null or char_length(handoff_detail) <= 200);
