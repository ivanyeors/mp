# 17 — What customers ask about: monthly Chat topic and Flag figures

**Issue:** not filed
**Type:** AFK
**Status:** built on `prd/chat-ai-replies/17-topic-and-flag-figures` (from slice 16's branch); the migration waits for the owner.
**Blocked by:** 12, 14, 15
**User stories:** 15
**Labels:** `enhancement`, `needs-triage`, `area:settings`, `privacy`

## Goal

The owner sees, each month, how many customer messages asked about each **Chat topic** and how
many raised each **Flag**, so the most common questions get an FAQ entry and the most common
problems get fixed. The figures are counts with no personal data, and they are kept after the
chats they came from are deleted at 12 months.

## Scope

**Migration** `<ts>_support_chat_topic_months.sql`:

```sql
create table if not exists public.support_chat_topic_months (
  month       date not null,              -- first day of the Singapore month
  kind        text not null check (kind in ('topic', 'flag', 'total')),
  key         text not null check (char_length(key) between 1 and 40),
  messages    integer not null check (messages >= 0),
  chats       integer not null check (chats >= 0),
  updated_at  timestamptz not null default now(),
  primary key (month, kind, key)
);
```

RLS on, no policy, `revoke all … from anon, authenticated`; the service role writes. No foreign
key to `support_chats`, so the 12-month deletion (slice 10) leaves it. A table comment says it
holds counts only and is kept.

**Runner** `runChatTopicMonths(admin, now)` in `lib/support/chat-topic-months.ts`, for the current
and the previous Singapore month (`aiUsageMonthStart`, `lib/ai/usage.ts`), upserting on
`(month, kind, key)`:

- `topic`, one row per topic id found: customer rows of that month (`created_at`) whose `topics`
  contains it; `chats` = distinct `chat_id`. A message with two topics counts once under each.
- `flag`, one row per Flag: the per-Flag count of `chatExpertFigures(month)` (slice 13,
  `lib/support/chat-figures.ts`), which counts `fixed:<flag>` `ai` rows. A flagged message has no
  topics (slice 12), so it is counted by its Flag only.
- `total`: `customer_messages` (every customer row that month, in every chat) and `tagged`
  (customer rows with `topics`), so the page can say how much of the chat the figures cover.

Months before the previous one are never rewritten, so deleting old chats never changes a stored
month. Returns `{ months: number } | { error: string }`; never throws. Wired into the daily job
(`app/api/cron/results-sla/route.ts`) in a `try` like `runSocialInboxMaintenance`, result in the
JSON as `supportChatTopics`.

**On the Agents page** (slice 14's "Website chat" section, guarded by `company` as the page is):

- The **Router card** gains "Asked about this month": the five largest topics with their share of
  tagged messages, from `CHAT_TOPICS` labels (`lib/support/chat-topics.ts`).
- The **Router detail page** (`/settings/company/agents/chat/router`) gains a "Topics" section:
  one table per month, newest first, every stored month: each topic's messages, chats and share of
  tagged messages; each Flag's count; and the coverage line "Tagged {tagged} of {customer_messages}
  customer messages. Chats handled by the team, and messages after a Handoff, are not counted."
  Under it, the topic list with each topic's `asks` words. A topic id no longer in `CHAT_TOPICS`
  shows as "{id} (retired)".
- The **Flags card** keeps slice 14's per-Flag count; no change.

**In the weekly sample** (slice 15): on the first Monday of a month, the Telegram message adds one
line, "Last month customers asked most about: {top five topics with counts}. See the Agents
page.", read from `support_chat_topic_months`. Counts and topic labels only.

No customer text, chat reference or Generic question appears anywhere in this slice.

## Acceptance criteria

- [ ] **Counts.** With seeded rows in one month: three `delivery` messages in two chats, one
      message tagged `prices` + `delivery` in a third chat, one untagged customer message answered
      by a `fixed:health` `ai` row, and two other untagged customer messages, the runner stores `topic/delivery` 4 messages and 3 chats, `topic/prices` 1,
      `flag/health` 1, `total/customer_messages` 7, `total/tagged` 4.
- [ ] **Flags are not topics.** A customer row with null `topics` whose chat has a `fixed:privacy`
      reply adds to `flag/privacy` and to no topic.
- [ ] **Kept after deletion.** Run the runner, delete the seeded chats, run it again with `now` two
      months later: the first month's rows are unchanged (fails a version that recomputes every
      month or reads live).
- [ ] **Idempotent.** Two runs on the same day leave the same rows.
- [ ] A failing read returns `{ error }`; the daily job still answers 200 and its JSON includes
      `supportChatTopics`.
- [ ] SQL assert `supabase/tests/chat-ai-replies/assert-17-topic-months.sql` prints
      `chat slice 17 ok`: a `kind` outside the list is refused; `anon` and `authenticated` cannot
      select; deleting a chat leaves the table's rows.
- [ ] Render test of the Router detail page with fixture months: every topic label appears, a
      retired id shows "(retired)", the coverage line names both numbers, and seeded marker
      strings from chat bodies and emails are absent from the HTML.
- [ ] The Monday message on the first Monday of a month has the topics line; on the second Monday
      it does not.
- [ ] `preview` screenshots, desktop and phone, of the Router card and the "Topics" section (sample
      data; add sample months to the preview fixtures).

## Build notes

- Count in SQL (`group by` over `unnest(topics)`) through one server-only function, or in
  pages of rows as `lib/ai/usage.ts` does (`PAGE_ROWS`); a month is a few thousand rows at most.
- Shares are of tagged messages, not of all customer messages: while the rollout share is below
  100%, and while team-handled chats are not tagged (PRD Question 9), the figures are a sample.
  Say so on the page.
- `supabase/` changes wait for the owner.

## As built

- **Migration** `20261218170000_support_chat_topic_months.sql`: the table as specified, plus a
  check that `month` is the first of a month. Checked by `scripts/check-chat-topic-months-sql.sh`
  (port 5617) and `supabase/tests/chat-ai-replies/assert-17-topic-months.sql`, listed in
  `.github/workflows/ci.yml`. Not applied anywhere.
- **One read per month.** `runChatTopicMonths` reads the month's `customer` and `ai` rows once
  (`chat_id, sender, topics, ai_expert`, in pages of 1,000 through `readAll`) and counts in code.
  The Flag `messages` come from `summariseExpertFigures` over those `ai` rows, the function behind
  `chatExpertFigures`, so the count is the same as the Flags card's; `chats` is the distinct
  `chat_id` of the `fixed:<flag>` rows, which `chatExpertFigures` does not give. Every Flag gets a
  row, zero included. Months are `singaporeMonth` / `monthRange` / `previousMonths` (the chat
  figures' own Singapore month helpers) rather than `aiUsageMonthStart`; same boundaries.
- **A topic that drops to nothing** in a rewritten month (a chat deleted on request) is set to 0
  rather than left at its old count; the page and the Telegram line hide zero topics.
- **The Router card** reads this month's stored row, so it lags by up to a day (the daily job).
- **The Topics section** is on the Router detail page below the instructions and By month
  panel, two months side by side from `xl`. The Flag rows are titled "Flags: Fixed reply sent",
  since the count includes the health reply the Checker sends, as on the Flags card.
- **Order in the daily job** (review fix): `runChatTopicMonths` runs before `postWeeklyAiSample`,
  so on a first Monday that is the 1st the line includes what was tagged since the previous day's
  run. `support-chat-topics.test.ts` asserts the order (it failed on the first order).
- **Weekly sample**: the line sits after the Expert lines. It is added on a Singapore Monday whose
  date is 1 to 7. If the week before that Monday had no AI reply, mark or Handoff, nothing is
  posted (as before), so neither is the line. A failed read leaves the line out and logs.
- **No privacy wording added.** This issue adds none; the approved section 4 and 8 text (slice 19)
  is unchanged. The table holds no personal data. Whether the policy should now name the kept
  monthly totals is the owner's call (slice 19 left it out because they did not exist yet).
- The runner's test adds its own `upsert` on top of `fakeSupabaseAdmin`, as the shop route tests
  do; the shared fake is unchanged.
- Left over from slice 16: `no_new_facts` keeps a sign before a price (`<$129`, `~$129`,
  `<S$129` are not `$129`).
