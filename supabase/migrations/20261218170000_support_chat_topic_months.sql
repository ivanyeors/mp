-- What customers ask about in the Website chat, month by month
-- (PRD-chat-ai-replies slice 17; CONTEXT.md, "Chat topic", "Flag").
--
-- One row per Singapore month, kind and key:
--   kind 'topic'  key a Chat topic id (lib/support/chat-topics.ts): customer
--                 messages of that month tagged with it, and their chats.
--   kind 'flag'   key a Flag id: the Flag's Fixed reply sent that month
--                 (ai rows with ai_expert 'fixed:<flag>'), and their chats.
--   kind 'total'  key 'customer_messages' (every customer message that month)
--                 or 'tagged' (those with topics), so the page can say how
--                 much of the chat the figures cover.
--
-- Counts only: no message text, chat id, email or Generic question. No
-- foreign key to support_chats, so the 12-month deletion (slice 10) leaves
-- these rows: they are kept. The daily job (runChatTopicMonths,
-- lib/support/chat-topic-months.ts) rewrites the current and the previous
-- month only, so deleting old chats never changes a stored month.
--
-- Server-only: RLS on, no policy, nothing granted to anon or authenticated;
-- the service role writes. Idempotent.

create table if not exists public.support_chat_topic_months (
  month       date not null,
  kind        text not null check (kind in ('topic', 'flag', 'total')),
  key         text not null check (char_length(key) between 1 and 40),
  messages    integer not null check (messages >= 0),
  chats       integer not null check (chats >= 0),
  updated_at  timestamptz not null default now(),
  primary key (month, kind, key)
);

alter table public.support_chat_topic_months drop constraint if exists support_chat_topic_months_first_day;
alter table public.support_chat_topic_months
  add constraint support_chat_topic_months_first_day
  check (extract(day from month) = 1);

alter table public.support_chat_topic_months enable row level security;
revoke all on public.support_chat_topic_months from anon, authenticated;

comment on table public.support_chat_topic_months is
  'Website chat: monthly counts of customer messages per Chat topic and per Flag, and how many were tagged (PRD-chat-ai-replies slice 17). Counts only, no personal data. Kept after the chats they came from are deleted. Server-only; written by the daily job.';
