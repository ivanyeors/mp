-- Website chats are kept 12 months after their last message (PRD-chat-ai-replies,
-- issue 10). The daily job (app/api/cron/results-sla, runSupportChatRetention in
-- lib/support/chat-retention.ts) removes chats whose last_message_at is more
-- than 12 calendar months old, at most 500 a run, oldest first; their messages
-- go with them through support_chat_messages.chat_id's on delete cascade.
--
-- 20261024120000_support_chats.sql says messages are never deleted, so their
-- count is the page's poll version. That still holds within a chat: a single
-- message is never deleted, only a whole chat once it expires.
--
-- This file deletes nothing; it adds the sweep's index and documents the rule.
--
-- Idempotent.

create index if not exists support_chats_last_message_at_idx
  on public.support_chats (last_message_at);

comment on table public.support_chats is
  'Website chats. Deleted, with their messages, 12 months after last_message_at by the daily job (lib/support/chat-retention.ts).';

comment on table public.support_chat_messages is
  'What each side wrote in a website chat. Single messages are never deleted; a whole chat''s messages go with it 12 months after the chat''s last_message_at.';
