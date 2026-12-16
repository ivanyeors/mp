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
`where handoff_telegram_message_id is not null`.

**Triggers.**

- **The customer asks.** A "Talk to the team" control, always visible in an `ai` chat (a quiet
  text button under the composer). `POST /api/support/chat/[id]/handoff`, rate-limited
  (`rateLimited(req, "support-chat-handoff", 10, 60_000)`), `openChat` as the other routes →
  `handOffChat(id, 'customer_asked')`.
- **The AI decides.** One tool, `hand_off`, `strict: true`,
  `input_schema: { type: "object", properties: { reason: { enum: ["outside_knowledge", "needs_action", "customer_asked", "customer_upset", "other"] }, summary: { type: "string", maxLength: 500 } }, required: ["reason", "summary"], additionalProperties: false }`.
  `tool_choice` stays `auto` (Opus 5.5 refuses forced tool use); the prompt says when to call it.
  When the response contains a `hand_off` call: store its text, if any, as the AI reply, then
  `handOffChat(id, 'ai_decided', { summary })`. No second model call.
- **Failures and ceilings** from slice 06 already call `handOffChat`.

**What a Handoff does** (`handOffChat` grows): the conditional update of slice 06, plus
`handoff_summary`; then, only if the update changed a row, post once to Telegram as a reply to the
chat's root notice:

```
🙋 NEEDS A PERSON · #REF
<name> · <email>
Why: <reason in words>
<summary, when the AI wrote one>
↩️ Reply to this message to answer them on the website.
```

and store its id in `handoff_telegram_message_id`. `chatIdForTelegramMessage`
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
Team-hours line. `staff_replied` shows no note (the join banner from slice 03 does the work).

**Report** — the General panel's Handoffs-by-reason figures (slice 06) now include
`customer_asked` and `ai_decided`.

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
- [ ] A fake model answer containing text and a `hand_off` tool call stores the text as one `ai`
      row and hands off `ai_decided` with the summary; a `hand_off` input with an extra field or a
      reason outside the enum hands off `failed` instead (strict schema validated in code too).
- [ ] The handoff route: 404 without the chat's token, 429 past the limit, idempotent.
- [ ] If the permission is built: a reply from a Telegram user without
      `telegram.social-inbox-reply` is not recorded and gets the denial reply; one with it is.
- [ ] `preview` screenshots, desktop and phone: the "Talk to the team" control, the note after
      `customer_asked` inside Team hours, and after `ai_decided` outside them (sample data).

## Build notes

- The race to check in the statechart is a customer message arriving while a Handoff or a Team
  reply is being recorded; slice 06's locked insert is what makes it safe. Do not add a second
  path that inserts `ai` rows.
- The existing away flow is unchanged: a Team reply while the customer is away still waits
  `STAFF_REPLY_SETTLE_MS` and emails the transcript (`lib/support/chat-telegram.ts:119`).
- `supabase/` changes wait for the owner.
