# 15 — Quality loop: unhelpful marks, "AI was wrong", and a weekly sample

**Issue:** not filed
**Type:** AFK, then HITL (the weekly read)
**Status:** not started
**Blocked by:** 07, 13
**User stories:** 9, 11, 12
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

When the AI is wrong, someone finds out. Customers and Staff can each mark an AI reply, the marks
are counted per Expert, and the owner reads a small sample every week.

## Scope

**Migration** `<ts>_support_chat_ai_marks.sql` on `support_chat_messages`:
`ai_customer_mark text null check (ai_customer_mark in ('unhelpful'))`,
`ai_staff_mark text null check (ai_staff_mark in ('wrong'))`, `ai_marked_at timestamptz null`;
constraint: all null unless `sender = 'ai'`.

**Customer mark.** Under each model-written AI reply (not a Fixed reply), a quiet "Not helpful"
button. `POST /api/support/chat/[id]/messages/[messageId]/mark`, `openChat` as the other routes,
rate-limited, idempotent. On the first mark in a chat, the page shows "Thanks. Want the team to
take a look?" with the "Talk to the team" control (slice 07). The mark itself does not hand off.

**Staff mark.** In Telegram, a reply of exactly `/wrong` (or `wrong`) to an AI reply's post sets
`ai_staff_mark` on that row and is not sent to the customer. `isChatReplyCandidate`
(`lib/support/chat-telegram.ts:82`) must recognise it before `recordStaffReply`, and it takes the
same permission as a Team reply. It does not take the chat over. The root
notice's hint line (slice 06) gains: "Reply /wrong to an AI answer to mark it."

**Figures.** `chatExpertFigures` (slice 13) gains `unhelpful` and `wrong` per Expert; the General
panel and the Agents page show them.

**Weekly sample (HITL).** The daily job, on Mondays, posts to Telegram: last week's AI replies,
Handoffs, marks per Expert, and ten references to read: every reply marked wrong, then marked
unhelpful, then random model-written replies up to ten. The owner reads them in the Telegram
threads; a miss becomes a case in slice 11's test set and, where it fits, a line in the Expert's
file.

## Acceptance criteria

- [ ] The migration refuses a mark on a `customer` row; applied twice it succeeds. SQL assert
      `supabase/tests/chat-ai-replies/assert-15-marks.sql` prints `chat slice 15 ok`.
- [ ] Mark route: 404 without the chat's token or for a message of another chat; a second mark
      changes nothing; a Fixed reply (`ai_model` null) cannot be marked.
- [ ] A Telegram `/wrong` reply to an AI post sets `ai_staff_mark`, inserts no `staff` row, leaves
      `handler = 'ai'`, and sends the customer nothing. A normal reply to the same post is still a
      Team reply and a takeover.
- [ ] `chatExpertFigures` counts one `unhelpful` and one `wrong` under the right Expert.
- [ ] The Monday message lists wrong-marked replies before random ones and at most ten references;
      on other days the job posts none.
- [ ] `preview` screenshots, desktop and phone, of the "Not helpful" button and the follow-up line
      (sample data).

## Build notes

- The mark button is a real `<button>` with an accessible name that includes "AI reply".
- `supabase/` changes wait for the owner.
- Marks leave with the chat at 12 months (slice 10); the monthly figures are counts, not rows, so
  they are read live and old months empty out. Say so on the panel ("last 12 months").

## As built

- **Late marks reach the weekly sample.** The Monday message reads two sets: the AI replies written
  last week, and every AI reply whose `ai_marked_at` falls in last week, whatever week it was
  written. So a reply from Friday 27 Nov marked on Tuesday 1 Dec is listed on Monday 7 Dec. In that
  message the marks per Expert are counted by when the mark landed. A reply marked outside last week
  is left out of the random picks. `ai_marked_at` holds the latest mark only: if the customer marks a
  reply one week and Staff mark it wrong the next, the second week lists it again (as wrong) and
  counts its unhelpful mark again.
- **No silent cut.** When more than ten replies were marked in the week, the list's header gives the
  total and says how many are listed, e.g. "To read: 15 marked last week (13 wrong, 2 unhelpful), the
  first 10 listed, wrong first:". The rest are in their chats' Telegram threads.
- **Monthly figures by reply time.** The General panel (and `chatExpertFigures`) counts a mark in the
  month of the reply, not the month of the mark, and says so on the panel.
- **No dedupe.** If the daily job runs twice on a Monday, the sample posts twice. Nothing records
  that it was posted.
- **A missed Monday means no sample that week.** The job does not catch up on Tuesday.
- References link to the reply's own post in the team's Telegram group; the message copies no chat
  text.
