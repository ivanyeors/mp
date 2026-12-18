-- AI replies in the Website chat (PRD-chat-ai-replies slice 03, ADR 0068;
-- CONTEXT.md, "Website chat").
--
-- support_chat_messages.sender gains `ai`: an AI reply, a message Claude
-- wrote and the chat sent without a person approving it. The page, the
-- transcript email and Telegram show it as "AI assistant". `staff` stays a
-- Team reply written in Telegram; `customer` stays the visitor. staff_name
-- is still only for `staff`.
--
-- support_chats.handler is who answers the chat now: `ai` or `team`. Every
-- existing and new chat is `team` until slice 04 decides otherwise. A
-- Handoff moves it from `ai` to `team`, once, never back.
--
-- The original sender check (20261024120000_support_chats.sql) was inline
-- and unnamed, so Postgres named it support_chat_messages_sender_check. It is
-- replaced by a constraint of the same name.
--
-- Idempotent.

alter table public.support_chat_messages
  drop constraint if exists support_chat_messages_sender_check;
alter table public.support_chat_messages
  add constraint support_chat_messages_sender_check check (sender in ('customer', 'staff', 'ai'));

alter table public.support_chats
  add column if not exists handler text not null default 'team';
alter table public.support_chats
  drop constraint if exists support_chats_handler_check;
alter table public.support_chats
  add constraint support_chats_handler_check check (handler in ('ai', 'team'));
