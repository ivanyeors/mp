# 04 — Chat AI settings: the off switch, the rollout, the ceilings

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 03
**User stories:** 8, 9
**Labels:** `enhancement`, `needs-triage`, `area:settings`

## Goal

The owner can switch AI replies on and off, choose which new chats get them, and set the ceilings,
on the General page beside the AI writing settings. Each new chat's Handler is decided at start.
Nothing calls a model yet: with the switch on, a chat is marked `ai` and is still answered by the
team until slice 06.

## Scope

**Settings module** `lib/ai/chat-settings.ts`, the same shape as `lib/ai/writing-settings.ts`:

| Field | Stored in | Default | Range |
|---|---|---|---|
| `enabled` | `support_chat_ai_enabled` | `false` | — |
| `sharePercent` | `support_chat_ai_share` | `0` | 0–100, integer |
| `testEmails` | table `support_chat_ai_testers`, one row (server-only, see below) | `[]` | up to 20 addresses of at most 320 characters, one per line, stored trimmed and lowercased |
| `repliesPerChat` | `support_chat_ai_replies_per_chat` | `20` | 1–50 |
| `attemptsPerDay` | `support_chat_ai_attempts_per_day` | `300` | 1–5000 |
| `attemptsPerEmailPerDay` | `support_chat_ai_attempts_per_email` | `40` | 1–500 |

The other five fields are `site_settings` keys. The testing emails are people's addresses, and
`site_settings` is readable by anyone with the public key (`public_read` policy, anon SELECT), so
they live in their own table with RLS on, no policy and nothing granted to anon or authenticated,
as `customer_segments` does (migration `20261217170000_support_chat_ai_testers.sql`). The table
holds the whole list in one row (`emails text[]`), so a save is one upsert and the last save wins
whole: two overlapping saves can't union their lists. The Audit log (a different permission,
`audit-log`) records `testEmailCount`, never an address.

- `chatAiSettingsFromRows` / `chatAiSettingsToRows` / `ChatAiSettingsSchema` (zod), defaults on
  any unreadable value, as `aiWritingSettingsFromRows` does.
- Reader `readChatAiSettings(admin?)` in `lib/ai/settings.ts` beside `readAiWritingSettings`: on a
  read error of either the keys or the testing emails it returns
  `{ ok: false, settings: { ...defaults, enabled: false } }` (fails closed).
- Saving writes the keys with the switch off, then the testing emails (one statement), then the
  switch on if chosen, so a failure part-way leaves AI replies off, never on for more people than
  chosen. The save reports what it wrote; the route audits from that (no second read) and answers
  `aiOff: true`. The panel keeps the owner's form as submitted and shows that AI replies are off
  for now, so saving again finishes what they asked.
- No model or effort setting: the chat uses `DEFAULT_AI_MODEL_ID` at effort `low`
  (`ponytail:` comment naming the ceiling: one model; add a setting when `AI_MODELS` has two).

**Route** `PUT /api/settings/chat-ai`, a copy of `app/api/settings/ai-writing/route.ts`:
`requireAdminContext("api-configs")`, schema parse, save, `invalidateTag("site-settings")`,
`recordAdminAction({ action: "settings.chat_ai", … })`.

**Panel** on `app/[lang]/settings/general/page.tsx` under the AI writing panel, titled "Website chat
AI": the switch, the share, the test emails, the three ceilings, and this month's figures (slice 06
fills them; until then "No AI replies yet this month."). Plain words: "AI replies to new website
chats", "Share of new chats", "Always on for these emails (for testing)", "AI replies in one
chat", "AI reply attempts a day, all chats", "AI reply attempts a day, one email". An attempt
counts whether or not it produced a reply, so the daily ceilings also bound spend on failures.

**Deciding the Handler at start** — pure function in `lib/support/chat-ai-rollout.ts`:

```ts
chatHandlerAtStart(s: ChatAiSettings, input: { chatId: string; email: string; claudeConfigured: boolean; recentTeamChat: boolean }): "ai" | "team"
```

`ai` only when `enabled`, `claudeConfigured` and not `recentTeamChat`, and either the lowercased email is in `testEmails`
or `bucket(chatId) < sharePercent`, where `bucket` is the first 8 hex digits of
`sha256(chatId)` as an integer mod 100. `startChat` (`lib/support/chat.ts:211`) reads the settings
and `claudeConfigured()` (`lib/ai/claude.ts:39`) and writes `handler` on insert; a settings read
failure gives `team`. `recentTeamChat` is true when another chat with the same lowercased email has
`handler = 'team'`, a Team reply (`team_replied_at` set) and `last_message_at` within the last 7
days: the AI would start without what the team said and could contradict it, so the new chat goes
to the team (no Handoff reason; it never was the AI's).

## Acceptance criteria

- [ ] `lib/ai/__tests__/chat-settings.test.ts`: defaults from no rows; out-of-range and non-numeric
      values fall back; `testEmails` are trimmed, lowercased and de-duplicated; the schema refuses
      `sharePercent: 101`, `repliesPerChat: 0`, `attemptsPerEmailPerDay: 0` and a malformed email.
- [ ] `readChatAiSettings` with a failing database returns `enabled: false`.
- [ ] `chatHandlerAtStart` table test: switch off → `team` even for a test email; Claude not
      configured → `team`; share 0 with a test email (any case) → `ai`; share 100 → `ai`; share 0
      without → `team`; `recentTeamChat` → `team` even for a test email at share 100; and over 1,000 random UUIDs at share 30, between 25% and 35% are `ai` (fails
      a version that ignores the share or uses `Math.random`, since the same id must always give the
      same answer: assert that too).
- [ ] A `startChat` test with settings on and a test email stores `handler = 'ai'`; with the
      settings read failing it stores `team`; with a team-handled chat from the same email 6 days
      ago it stores `team`, and 8 days ago `ai`.
- [ ] Route test: a user without `api-configs` gets 403; a valid body is saved and audited once.
- [ ] `preview` screenshots of the General page panel, desktop and phone (sample data).

## Build notes

- The General page is `requireAdminPage("api-configs")`; the chat switch takes the same permission
  as AI writing. If the owner wants it Owner-only, that is a new permission key in
  `lib/auth/permissions.ts`; ask before adding one.
- One migration, `20261217170000_support_chat_ai_testers.sql`, for the testing emails only: they
  are personal data and `site_settings` is public (`handler` came in slice 03).
  `scripts/check-chat-ai-testers-sql.sh` proves RLS is on and nothing is granted to anon or
  authenticated.
- An email containing `*` cannot match its own row through `escapeLikePattern`, so it goes to the
  team without the recent-team-chat lookup.
