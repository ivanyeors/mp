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
