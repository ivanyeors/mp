-- Themes of the Website chat's `other` questions, one row per Singapore month
-- (PRD-chat-ai-replies slice 18, guardrail 26; CONTEXT.md, "Theme").
--
-- Once a month the daily job (runChatThemeGrouping, lib/support/chat-themes.ts)
-- sends the previous month's Generic questions tagged `other`, as a numbered
-- list with no chat id or email, to one model call that groups them. Code keeps
-- a Theme only when at least five different customers asked it and its name
-- and description pass the Generic question cleaning, then stores the month
-- once (`on conflict do nothing`).
--
--   month       first day of the Singapore month grouped
--   questions   how many questions were grouped (at most 2,000)
--   customers   how many different customers asked them
--   sampled     true when the month had more than 2,000 and a random 2,000
--               were sent
--   themes      [{ name, description, customers, questions }], read through
--               a zod schema
--
-- No Generic question, chat id or email is stored here. No foreign key to
-- support_chats, so the 12-month deletion (slice 10) leaves these rows.
--
-- Server-only: RLS on, no policy, nothing granted to anon or authenticated;
-- the service role writes. Idempotent.

create table if not exists public.support_chat_theme_months (
  month       date primary key,
  questions   integer not null check (questions >= 0),
  customers   integer not null check (customers >= 0),
  sampled     boolean not null default false,
  themes      jsonb not null default '[]'::jsonb,
  grouped_at  timestamptz not null default now()
);

alter table public.support_chat_theme_months drop constraint if exists support_chat_theme_months_first_day;
alter table public.support_chat_theme_months
  add constraint support_chat_theme_months_first_day
  check (extract(day from month) = 1);

alter table public.support_chat_theme_months drop constraint if exists support_chat_theme_months_themes_array;
alter table public.support_chat_theme_months
  add constraint support_chat_theme_months_themes_array
  check (jsonb_typeof(themes) = 'array' and jsonb_array_length(themes) <= 15);

alter table public.support_chat_theme_months enable row level security;
revoke all on public.support_chat_theme_months from anon, authenticated;

comment on table public.support_chat_theme_months is
  'Website chat: Themes of the Generic questions tagged other, one row per month, each Theme asked by at least five customers (PRD-chat-ai-replies slice 18). No question text, chat id or email. Kept after the chats they came from are deleted. Server-only; written once per month by the daily job.';
