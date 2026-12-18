# 18 — Themes: what the `other` questions have in common, once a month

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 17
**User stories:** 16
**Labels:** `enhancement`, `needs-triage`, `area:settings`, `privacy`

## Goal

The questions that fit no **Chat topic** are where the missing FAQ entries hide. Once a month the
**Generic questions** tagged `other` are grouped into **Themes**, and a Theme is shown only when at
least five different customers asked it, so no Theme points at one person. The owner can copy the
Themes to plan FAQ entries.

## Scope

**Migration** `<ts>_support_chat_theme_months.sql`:

```sql
create table if not exists public.support_chat_theme_months (
  month       date primary key,            -- first day of the Singapore month grouped
  questions   integer not null check (questions >= 0),
  customers   integer not null check (customers >= 0),
  sampled     boolean not null default false,
  themes      jsonb not null default '[]'::jsonb,
  grouped_at  timestamptz not null default now()
);
```

`themes` is `{ name, description, customers, questions }[]`, written only by the runner and read
through a zod schema. No Generic question, chat id or email is stored here. RLS on, no policy,
`revoke all … from anon, authenticated`. No foreign key, so the 12-month deletion leaves it.

**File** `company/chat/themes.md`: frontmatter `model: claude-opus-5-5`; body: "You are given
numbered questions customers asked in a shop's website chat, already written without personal
details. Group questions that ask the same thing. Name each group in a few words and describe it in
one sentence a stranger could read. Use no names, numbers, email addresses or dates from the
questions. Put each question in at most one group. Leave out questions that fit no group." It is
read by the runner alone, not by `readChatHarness()`, so a problem in it never turns AI replies off.
Slice 14's detail page shows it beside the Router (`/settings/company/agents/chat/themes`).

**Runner** `runChatThemeGrouping(admin, now, deps)` in `lib/support/chat-themes.ts`, called from
the daily job after `runChatTopicMonths`, result in the JSON as `supportChatThemes`:

1. Runs on Singapore days 1 to 7 of a month, for the previous month, while that month has no
   `support_chat_theme_months` row and AI replies are switched on (guardrail 10: off means no
   model call anywhere in the chat). Otherwise returns `{ skipped }`.
2. Reads that month's customer rows with `'other' = any(topics)` and a `generic_question` (the
   only rows that hold one: slice 12 keeps the text for `other` alone), with
   `lower(support_chats.email)` as the customer. The email stays on the server: it is used only to
   count customers and is never sent or stored.
3. Fewer than five customers in all → store the month with `themes = []` and make no call.
4. More than 2,000 questions → a random 2,000, `sampled = true`
   (`ponytail:` the ceiling is one request's size; past it, group in batches and merge).
5. One call, Claude Opus 5.5, as the Router's call shape (slice 12): `system` = `themes.md`; one
   user message holding the questions as a numbered list (index and text only); structured output
   `{ themes: { name: string, description: string, questions: integer[] }[] }`, at most 15 themes,
   `max_tokens: 4000`, effort `low`, `{ timeout: 60_000, maxRetries: 1 }`. A refusal, timeout or
   answer outside the schema → `{ error }`, no row; the next day retries, up to day 7.
6. In code: drop indexes out of range; an index in two themes counts in the first only; a theme's
   `customers` = distinct customers of its questions; keep themes with `customers >= 5`
   (`THEME_MIN_CUSTOMERS`); drop a theme whose `name` or `description` fails
   `cleanGenericQuestion` (slice 12); sort by `customers`. Store the row with `on conflict do
   nothing`, so a month is grouped once.

**On the Router detail page** (slice 17's "Topics" section): "Other questions, grouped" per month:
each Theme's name, description and number of customers, and "{questions} questions from
{customers} customers; themes asked by fewer than 5 customers are not shown" (plus "a sample of
2,000" when `sampled`). A "Copy" button (`copy-button.tsx` on the Agents page) copies the month's
Themes as plain lines ("name: description (N customers)") for planning FAQ entries; this is the
export. No single Generic question is ever shown or exported.

## Acceptance criteria

- [ ] **Five customers.** With a fake model grouping 12 questions into theme A (questions from 5
      different emails) and theme B (6 questions from 4 emails, two of them the same email in
      different chats), only A is stored (fails a version that counts questions or chats).
- [ ] **What the model sees.** The request holds the numbered questions and nothing else: with
      seeded chat ids, emails, bodies and marker strings in the same chats, none is in the request.
- [ ] **One question, one theme.** A fake answer putting question 3 in two themes counts it in the
      first only; an index of 999 is ignored.
- [ ] **Theme text is checked.** A fake theme named "Orders for jane@example.com" or described
      with "MP-20261216-0042" is dropped.
- [ ] **Once a month.** A second run in the same month makes no call; a run on day 8 with no row
      makes no call; a run with the switch off makes no call.
- [ ] **Too few.** With four customers' `other` questions, a row with `themes = []` is stored and
      the fake client saw no call.
- [ ] **Failure.** A refusal stores no row and returns `{ error }`; the daily job still answers 200.
- [ ] SQL assert `supabase/tests/chat-ai-replies/assert-18-themes.sql` prints `chat slice 18 ok`:
      a second insert for the same month is refused; `anon` and `authenticated` cannot select;
      deleting the month's chats leaves the row.
- [ ] Render test: the themes, the "fewer than 5 customers" line and the Copy button appear; the
      copied text has one line per theme.
- [ ] `preview` screenshots, desktop and phone, of "Other questions, grouped" (sample data).

## Build notes

- One call a month: about 2,000 questions of 20 tokens each is 40,000 input tokens, about $0.16
  at $4 per million, plus a few thousand output tokens. It is outside the reply ceilings and
  counts against none of them.
- The five-customer minimum is the protection against a Theme that describes one person; keep
  `THEME_MIN_CUSTOMERS` a constant with its own test, not a setting.
- Grouping only `other` is v1. Themes inside a named topic ("what about sizing?") would reuse the
  runner with a topic argument; not built until the owner asks.
- `company/chat/` and `supabase/` changes wait for the owner.

## As built

- **Migration** `20261218190000_support_chat_theme_months.sql`: the table as specified, plus checks
  that `month` is the first of a month and that `themes` is an array of at most 15. Checked by
  `scripts/check-chat-theme-months-sql.sh` (port 5618) and
  `supabase/tests/chat-ai-replies/assert-18-themes.sql`, listed in `.github/workflows/ci.yml`.
  Not applied anywhere.
- **Runner** `runChatThemeGrouping` in `lib/support/chat-themes.ts`, called by the daily job right
  after `runChatTopicMonths`; `supportChatThemes` in its JSON. It returns `{ skipped }` on Singapore
  days 8 onward, when the month's row exists, or when AI replies are off or their settings cannot
  be read. It reads the month's customer rows with `topics @> {other}` and a `generic_question`,
  with `support_chats.email` through an inner embed, and runs each question through
  `cleanGenericQuestion` again before sending (a row that no longer passes is left out). The
  email, trimmed and lower-cased, only counts customers.
- **The call** has the Router's shape: the chat's own `claudeClient()` (same key), the beta
  endpoint with the server-side refusal fallback, `effort: "low"`, a JSON schema, `max_tokens:
  4000`, `{ timeout: 60_000, maxRetries: 1 }`, `system` = the body of `company/chat/themes.md`,
  one user message of `1. …` lines. A thrown error, a `stop_reason` other than `end_turn`, text
  that is not JSON, an answer outside the zod schema (16 or more themes included) or no Claude key
  returns `{ error }` and stores nothing. Its tokens are returned in the job's JSON and recorded
  nowhere else: the call counts against no ceiling and is not in the chat's monthly AI cost figure.
- **Theme text**: a name must pass `cleanGenericQuestion` and be at most 60 characters; a
  description must pass `cleanGenericQuestion` (so at most 150). A repeated index inside one theme
  counts once.
- **`customers` and `questions` on the row** are those of what was sent: with a sample, 2,000 and
  the customers among them.
- **`themes.md`** is read by `readThemesFile` (frontmatter `model` must be in `AI_MODELS`), never by
  `readChatHarness()`; a test writes a broken one and the harness still loads.
- **Pages**: "Other questions, grouped" sits inside the Router page's Topics section, above "The
  topics", up to 6 months, two side by side from `xl`, with a link to the Themes page. The Themes
  page (`/settings/company/agents/chat/themes`) shows `themes.md`, its model and the same block,
  and no By month panel. A month with no kept Theme says so and has no Copy button. A stored month
  whose `themes` fails the zod schema is not shown.
- **No privacy wording added.** The issue gives none, and slice 19's approved sentences are
  unchanged. Section 4 already says the summary is kept "with your message" and deleted with the
  chat; the Themes are kept after that, hold no question, and are shown only for five or more
  customers. Whether the policy should name the kept monthly Themes (and slice 17's counts) is the
  owner's call.
- **Review fixes (round 2):**
  - The Themes step is the last step of the daily job, after retention, the page inspections and
    the SEO sources. It returns `{ skipped: "no_time_left" }` when less than 130 s
    (`THEMES_TIME_NEEDED_MS`) of the job's 300 s remain, measured from the handler's start with
    `Date.now()`; the cron test drives that clock. Topic months still run before the weekly sample.
  - Unreadable chat AI settings return `{ error: "settings_unreadable" }`, not
    `{ skipped: "switched_off" }`, so the job's JSON shows it.
  - A later theme whose cleaned name equals an earlier one (any case) is dropped and its questions
    stay uncounted; the page keys each theme by index and name.
  - The `ponytail:` on `THEMES_MAX_TOKENS` names the lower ceiling: the answer lists every index,
    so past about 1,300 grouped questions it can exceed 4,000 output tokens or 60 s and that month
    is never grouped; the upgrade is a higher `max_tokens` with streaming, or batches.
