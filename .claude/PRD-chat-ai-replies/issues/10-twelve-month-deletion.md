# 10 — Delete chats 12 months after their last message

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 01
**User stories:** 10
**Labels:** `enhancement`, `needs-triage`, `privacy`

## Goal

Website chats stop being kept forever: the daily job deletes every chat whose last message is more
than 12 months old, with its messages, and nothing younger.

## Scope

**Runner** `runSupportChatRetention(admin, now)` in `lib/support/chat-retention.ts`:

```ts
admin.from("support_chats").delete().lt("last_message_at", cutoff).select("id")
```

where `cutoff` is `now` minus 12 calendar months (`setUTCMonth(getUTCMonth() - 12)`), in batches
of at most 500 ids per run (select the oldest 500 ids first, then delete `in` those ids), returning
`{ deleted: number } | { error: string }`. `support_chat_messages` go with them
(`on delete cascade`, `20261024120000_support_chats.sql:90`). Never throws.

**Wiring.** Add it to the daily job, `app/api/cron/results-sla/route.ts` (run from `vercel.json`
at 02:00 UTC), in a `try` like `runSocialInboxMaintenance` (line 494), and include its result in
the job's JSON answer. No third cron (ADR 0030).

**Migration** `<ts>_support_chat_retention.sql`:

- index `support_chats (last_message_at)` for the sweep;
- `comment on table public.support_chats` and `public.support_chat_messages` saying chats are
  deleted 12 months after `last_message_at` (PRD-chat-ai-replies). The original header says
  "Messages are never deleted, so their count is also the page's poll version"
  (`20261024120000_support_chats.sql:23`): that still holds within a chat (single messages are never
  deleted; whole chats are). Do not edit the old file.

## Acceptance criteria

- [ ] A test with chats whose `last_message_at` is 11 months, 12 months minus a day, 12 months plus
      a day and 13 months before `now`: only the last two are deleted, with their messages; a chat
      started 3 years ago whose last message was last week is kept (fails a version that uses
      `created_at`).
- [ ] With 1,200 expired chats, one run deletes 500 and reports `deleted: 500`; three runs clear
      them.
- [ ] A failing delete returns `{ error }` and the daily job still runs its later steps and answers
      200 (assert on the route with the runner stubbed to fail).
- [ ] The cron route's JSON includes `supportChatRetention`.
- [ ] `destructiveSql` (exported by `.claude/hooks/guard.mjs`) returns null for the migration file (it deletes
      nothing; the delete is a filtered supabase-js call, not SQL).

## Build notes

- The guard blocks SQL that deletes without a `WHERE`; this slice writes no such SQL. If you write
  a SQL assert that cleans up fixtures, use `delete … where id in (…)`.
- Deleting a chat removes the row the emailed transcript came from; the email is the customer's
  copy. Telegram and the support inbox keep theirs (owner accepted, 2026-12-17; the privacy policy says so).
- `supabase/` changes wait for the owner.
- A customer who opens an old transcript's "Open your chat" link after deletion sees the chat
  list's normal "not found" state; check that it reads sensibly in `preview` (sample data).
