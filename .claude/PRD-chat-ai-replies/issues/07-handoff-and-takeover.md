# 07 — Handoff to the team in Telegram, and takeover

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 06
**User stories:** 3, 6, 7, 9
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

A customer can always reach a person and is told when to expect them; the AI can decide to pass a
chat on with a summary; and Staff pick the chat up in Telegram without re-asking. A Team reply
stops the AI for good.

## Scope

**Migration** `<ts>_support_chat_handoff.sql`: `support_chats.handoff_summary text null check (length(handoff_summary) <= 600)`,
`support_chats.handoff_telegram_message_id bigint null` with a unique partial index
`where handoff_telegram_message_id is not null`; `handoff_posted_at timestamptz null` (set only
when Telegram accepted the notice); `handoff_reminded_at timestamptz null`.

**Triggers.**

- **The customer asks.** A "Talk to the team" control, always visible in an `ai` chat (a quiet
  text button under the composer). `POST /api/support/chat/[id]/handoff`, rate-limited
  (`rateLimited(req, "support-chat-handoff", 10, 60_000)`), `openChat` as the other routes →
  `handOffChat(id, 'customer_asked')`.
- **The AI decides.** One tool, `hand_off`, `strict: true`,
  `input_schema: { type: "object", properties: { reason: { enum: ["outside_knowledge", "needs_action", "customer_asked", "customer_upset", "order_check", "other"] }, summary: { type: "string", maxLength: 500 } }, required: ["reason", "summary"], additionalProperties: false }`.
  `tool_choice` stays `auto` (Opus 5.5 refuses forced tool use); the prompt says when to call it.
  The Checker's `stop` rule now accepts `stop_reason: "tool_use"` when every call is a tool this
  request offered. When the response contains a `hand_off` call: run the Checker on its text, if
  any; store the text as the AI reply only if it passes (a failed text is dropped, and the Handoff
  still happens); then `handOffChat(id, <the tool's reason>, { summary })`. The chat stores the
  specific reason, not a catch-all. No second model call. The summary is cleaned before storing:
  URLs removed, masked with `maskSensitive`, cut to 500 characters.
- **Failures and ceilings** from slice 06 already call `handOffChat`.

**What a Handoff does** (`handOffChat` grows): the conditional update of slice 06, plus
`handoff_summary`; then, only if the update changed a row, post once to Telegram as a reply to the
chat's root notice:

```
🙋 NEEDS A PERSON · #REF
<name> · <email>
Why: <reason in words>
AI summary, unverified: <summary, when the AI wrote one>
↩️ Reply to this message to answer them on the website.
```

and store its id in `handoff_telegram_message_id` and the time in `handoff_posted_at`. The summary
is written from the customer's own words, so it is labelled and carries no links; Staff should read
the thread before acting on it. `privacy_request` heads the notice `🔒 PRIVACY REQUEST · #REF`
and `distress` `🚨 URGENT · #REF`.

**Delivery of the notice.** The post is tried twice in the job. If both fail,
`handoff_posted_at` stays null and `retryHandoffNotice(chatId)` (conditional on it still being
null, so two callers post once) runs from `touchChat`, from the leave route and, for every chat
with an unposted notice, from the daily job. While a Handoff is more than 60 seconds old and
unposted, `ChatView.handoffUnposted` is true and the customer's note reads "We couldn't reach the
team just now. Please message us on WhatsApp." with the link.

**A Handoff nobody answers.**

- `touchChat`, inside Team hours, when `handed_off_at` is over 10 minutes old, there is no `staff`
  message since, and `handoff_reminded_at` is null: post "⏰ Still waiting · #REF" as a reply to
  the notice and set `handoff_reminded_at`. (`ponytail:` it needs the customer's page open; the
  only crons are daily. A due-reminder runner is the upgrade if the morning list shows misses.)
- The daily job (02:00 UTC, 10am in Singapore) posts one message listing every chat handed off
  with no `staff` message since: reference, name, reason, how long ago.
- **The customer comes back.** A customer message in a `team` chat more than 6 hours after the
  chat's previous message posts "↩️ Customer is back · #REF" under the thread, so an old thread
  does not hide a new question.

**Transcript email** (`lib/email/support-chat.ts`): when the chat was handed off and has no Team
reply yet, the email ends "We've passed this to our team. They'll reply by email and in your
chat." (or the WhatsApp line when the notice is unposted). A customer who left is told someone
will follow up. `chatIdForTelegramMessage`
(`lib/support/chat.ts:383`) also matches that column, so a reply to the notice reaches the chat.
`staff_replied` posts no notice.

**Takeover** (`recordStaffReply`, `lib/support/chat.ts:398`): the `handOffChat(chat.id, 'staff_replied')`
from slice 06, before the insert. From then on `replyToCustomer` never claims the chat.

**Permission for Team replies** (PRD Question 2; build only if the owner says yes):
`handleChatReplyUpdate` (`lib/support/chat-telegram.ts:91`) calls
`authorizeTelegramAction(from.id, "telegram.social-inbox-reply")` (as
`lib/social-inbox/telegram-handler.ts:65`) before `recordStaffReply`, and on a denial replies in the
group with the same wording the social inbox uses. If the owner says no, leave the check out.

**What the customer sees** — the handed-off note from slice 06, now reason-aware: `customer_asked`
"I've asked the team to join."; any other reason "I've passed this to the team."; followed by the
Team-hours line; or the WhatsApp line while the notice is unposted. `staff_replied` shows no note (the join banner from slice 03 does the work).

**Report** — the General panel's Handoffs-by-reason figures (slice 06) now include
every reason in the PRD's list.

## Acceptance criteria

- [ ] **Statechart first.** The `statechart` report for `handler` (`ai → team`, `team` final) with
      events customer message, AI reply insert, customer asks, AI `hand_off`, failure, Team reply,
      end chat. Rule: no `ai` row after `team`; one Handoff notice per chat. The report and its
      Mermaid chart are in the pull request.
- [ ] After `handler = 'team'` (each reason), a new customer message makes no model call (fake
      client call count 0).
- [ ] A Team reply on an `ai` chat sets `handoff_reason = 'staff_replied'` and posts no 🙋 notice; a
      Team reply on a `team` chat changes neither field.
- [ ] Two Handoffs on one chat (the button pressed twice, or the button and the AI at once) post the
      🙋 notice once and keep the first reason.
- [ ] The notice text carries the reason in words and the AI's summary; a staff reply to the notice
      (its stored Telegram id) is recorded as a `staff` message on the chat.
- [ ] A fake model answer containing text and a `hand_off` tool call with reason `needs_action`
      stores the text as one `ai` row and sets `handoff_reason = 'needs_action'` with the summary;
      the same with text "this relieves neck pain" stores no `ai` row and still hands off
      `needs_action`; a summary containing a URL and a card number is stored without either; a `hand_off` input with an extra field or a
      reason outside the enum hands off `failed` instead (strict schema validated in code too).
- [ ] The handoff route: 404 without the chat's token, 429 past the limit, idempotent.
- [ ] **Unposted notice.** With Telegram failing twice, `handoff_posted_at` is null and the chat
      view has `handoffUnposted` after 60 s; the next poll with Telegram working posts the notice
      once and clears it; two concurrent retries post once.
- [ ] **Reminder.** A poll 11 minutes after a Handoff inside Team hours posts one "Still waiting";
      a second poll posts none; outside Team hours none; after a Team reply none.
- [ ] **Morning list.** The daily job's message names a chat handed off yesterday with no Team
      reply and not one that has a `staff` message.
- [ ] **Customer is back.** A customer message 7 hours after the last one in a `team` chat posts
      the notice; one 5 hours after does not; in an `ai` chat never.
- [ ] The `left` transcript of a handed-off chat with no Team reply contains "passed this to our
      team"; with a Team reply it does not.
- [ ] If the permission is built: a reply from a Telegram user without
      `telegram.social-inbox-reply` is not recorded and gets the denial reply; one with it is.
- [ ] `preview` screenshots, desktop and phone: the "Talk to the team" control, the WhatsApp
      note for an unposted notice, the note after
      `customer_asked` inside Team hours, and after `needs_action` outside them (sample data).

## Build notes

- The race to check in the statechart is a customer message arriving while a Handoff or a Team
  reply is being recorded; slice 06's locked insert is what makes it safe. Do not add a second
  path that inserts `ai` rows.
- The existing away flow is unchanged: a Team reply while the customer is away still waits
  `STAFF_REPLY_SETTLE_MS` and emails the transcript (`lib/support/chat-telegram.ts:119`).
- `supabase/` changes wait for the owner.
