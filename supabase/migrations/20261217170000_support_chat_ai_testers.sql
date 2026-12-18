-- The emails whose Website chats always get AI replies while the switch is on
-- (PRD-chat-ai-replies slice 04, ADR 0068): "Always on for these emails (for
-- testing)" on General. Up to 20, each trimmed and lowercased.
--
-- One row holds the whole list, so a save replaces it in one statement and
-- the last save wins whole: two overlapping saves can never union their
-- lists and turn AI replies on for more people than either chose.
--
-- Server-only: RLS on with no policy, nothing granted to anon or
-- authenticated. Never in `site_settings`, which anyone can read: these are
-- people's email addresses. The switch, the share and the ceilings are not
-- personal data and stay in `site_settings` (`support_chat_ai_*`). The
-- service role reads the list when a chat starts and from General, and
-- writes it from PUT /api/settings/chat-ai, which has checked `api-configs`.
-- The Audit log records how many emails, never which.
--
-- Idempotent.

create or replace function public.support_chat_ai_testers_valid(emails text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(emails) <= 20
     and coalesce(bool_and(e is not null and e = lower(btrim(e)) and length(e) between 3 and 320), true)
  from unnest(emails) as e
$$;
revoke all on function public.support_chat_ai_testers_valid(text[]) from public, anon, authenticated;
grant execute on function public.support_chat_ai_testers_valid(text[]) to service_role;

create table if not exists public.support_chat_ai_testers (
  id         boolean primary key default true check (id),
  emails     text[] not null default '{}' check (public.support_chat_ai_testers_valid(emails)),
  updated_at timestamptz not null default now()
);

alter table public.support_chat_ai_testers enable row level security;
revoke all on public.support_chat_ai_testers from anon, authenticated;

comment on table public.support_chat_ai_testers is
  'Website chat AI testing emails (PRD-chat-ai-replies slice 04), the whole list in one row. Personal data, so not in site_settings, which anyone can read. Server-only.';
