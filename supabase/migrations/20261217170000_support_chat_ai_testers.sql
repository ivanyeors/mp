-- The emails whose Website chats always get AI replies while the switch is on
-- (PRD-chat-ai-replies slice 04, ADR 0068): "Always on for these emails (for
-- testing)" on General. Up to 20, stored trimmed and lowercased.
--
-- Server-only: RLS on with no policy, nothing granted to anon or
-- authenticated. Never in `site_settings`, which anyone can read: these are
-- people's email addresses. The switch, the share and the ceilings are not
-- personal data and stay in `site_settings` (`support_chat_ai_*`). The
-- service role reads the list when a chat starts and from General, and
-- writes it from PUT /api/settings/chat-ai, which has checked `api-configs`.
--
-- Idempotent.

create table if not exists public.support_chat_ai_testers (
  email      text primary key check (email = lower(btrim(email)) and length(email) between 3 and 320),
  created_at timestamptz not null default now()
);

alter table public.support_chat_ai_testers enable row level security;
revoke all on public.support_chat_ai_testers from anon, authenticated;

comment on table public.support_chat_ai_testers is
  'Website chat AI testing emails (PRD-chat-ai-replies slice 04). Personal data, so not in site_settings, which anyone can read. Server-only.';
