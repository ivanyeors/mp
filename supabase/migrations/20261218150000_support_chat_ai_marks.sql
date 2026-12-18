-- The Website chat's quality loop (PRD-chat-ai-replies slice 15; CONTEXT.md,
-- "Website chat").
--
-- support_chat_messages, on an `ai` row only:
--   ai_customer_mark  'unhelpful' once the customer pressed "Not helpful"
--     under a model-written reply (never on a Fixed reply: ai_model is null
--     there). Set once, never cleared.
--   ai_staff_mark  'wrong' once Staff replied /wrong to the reply's post in
--     Telegram. Set once, never cleared.
--   ai_marked_at  when the latest mark landed; set exactly when a mark is.
--
-- The marks are counted per Expert (chatExpertFigures) and read in the weekly
-- sample, both live: no count or copy is stored elsewhere, so a mark leaves
-- with its chat at 12 months (support_chat_messages.chat_id is on delete
-- cascade).
--
-- Server-only, as the table already is: RLS on, no policy, nothing granted to
-- anon or authenticated. Safe to apply before the code deploys: nullable
-- columns nothing reads yet. Idempotent.

alter table public.support_chat_messages
  add column if not exists ai_customer_mark text,
  add column if not exists ai_staff_mark text,
  add column if not exists ai_marked_at timestamptz;

alter table public.support_chat_messages drop constraint if exists support_chat_messages_ai_customer_mark_check;
alter table public.support_chat_messages
  add constraint support_chat_messages_ai_customer_mark_check
  check (ai_customer_mark is null or ai_customer_mark in ('unhelpful'));

alter table public.support_chat_messages drop constraint if exists support_chat_messages_ai_staff_mark_check;
alter table public.support_chat_messages
  add constraint support_chat_messages_ai_staff_mark_check
  check (ai_staff_mark is null or ai_staff_mark in ('wrong'));

alter table public.support_chat_messages drop constraint if exists support_chat_messages_ai_marks_on_ai;
alter table public.support_chat_messages
  add constraint support_chat_messages_ai_marks_on_ai
  check (sender = 'ai' or (ai_customer_mark is null and ai_staff_mark is null and ai_marked_at is null));

alter table public.support_chat_messages drop constraint if exists support_chat_messages_ai_customer_mark_model;
alter table public.support_chat_messages
  add constraint support_chat_messages_ai_customer_mark_model
  check (ai_customer_mark is null or ai_model is not null);

alter table public.support_chat_messages drop constraint if exists support_chat_messages_ai_marked_at;
alter table public.support_chat_messages
  add constraint support_chat_messages_ai_marked_at
  check ((ai_marked_at is null) = (ai_customer_mark is null and ai_staff_mark is null));

alter table public.support_chat_messages enable row level security;
revoke all on public.support_chat_messages from anon, authenticated;
