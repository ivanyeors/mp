# 03 — The `ai` sender and the Handler, everywhere a message is shown

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 01
**User stories:** 2
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

The schema and every surface that shows a chat message know a third sender, `ai`, and label it
"AI assistant", before anything writes one. A customer can tell an AI reply from a Team reply at a
glance on the page, in the past-chats list, in the transcript email and in Telegram.

## Scope

**Migration** `supabase/migrations/<ts>_support_chat_ai_sender.sql` (idempotent, as the original
`20261024120000_support_chats.sql` is):

- `support_chat_messages.sender` check becomes `sender in ('customer', 'staff', 'ai')`. The original
  check is inline and unnamed, so Postgres named it `support_chat_messages_sender_check`; confirm
  with `\d support_chat_messages`, then `drop constraint if exists` and add it back named. (The
  guard allows dropping a constraint; it blocks dropping a column.)
- `support_chats.handler text not null default 'team' check (handler in ('ai', 'team'))`. Every
  existing and new chat is `team` until slice 04 decides otherwise.
- A header comment saying what `ai` and `handler` mean, pointing at this PRD.

**Types** (`lib/support/chat.ts`): `sender: "customer" | "staff" | "ai"` in `MessageRow` and
`ChatMessageView`; `handler` on `SupportChatRow`, in `CHAT_COLUMNS`, and on `ChatView` (the page
needs it in slice 06). `TranscriptMessage.sender` in `lib/email/support-chat.ts:53` likewise.

**Page** (`components/support/`):

- `MessageBubble` (`support-chat-parts.tsx:103`): an `ai` message gets its own avatar (not the
  `Sparkles` `AssistantAvatar`, which marks the chat's own notes, and not a letter avatar) and the
  label "AI assistant · mpillow". `staff` keeps "<first name> · mpillow team".
- **Join banner**: before the first `staff` message in a chat that has an earlier `ai` message, a
  centred line "<Name> from the mpillow team joined".
- `chatStatusLine` (`support-chat-parts.tsx:24`): last message `ai` reads "AI assistant replied ·
  Chat #REF".
- Unread badge (`support-chat-engine.tsx:39`): count `staff` and `ai` messages.
- Past-chats list (`support-chat.tsx:143`): prefix "AI assistant: " for `ai` (today anything not
  `staff` reads "You: ").
- **Accessibility.** The message list's `aria-label` (`support-chat-window.tsx:129`, "your chat
  with the mpillow team") becomes "your chat with mpillow". Each bubble's sender label is read
  before its text. The join banner is in an `aria-live="polite"` region so a screen reader
  announces that a person joined.

**Transcript email** (`speaker()`, `lib/email/support-chat.ts:88`): `ai` → "AI assistant
(mpillow)"; `staff` unchanged "<name> (mpillow team)"; card tone `outline` for both.

**Telegram** (`lib/support/chat-notices.ts`): `renderAiReply(chat, body)` →
`🤖 #REF · AI assistant\n<body>`. Not called until slice 06.

## Acceptance criteria

- [ ] Applied to a local database, the migration lets an `ai` row in and still refuses
      `sender = 'bot'`; `handler` defaults to `team` and refuses `'staff'`. A SQL assert in
      `supabase/tests/chat-ai-replies/assert-03-sender.sql` (pattern:
      `supabase/tests/loyalty-points/assert-03-earning.sql`) prints `chat slice 03 ok`.
- [ ] Running the migration twice succeeds (idempotent).
- [ ] A render test renders one `customer`, one `ai` and one `staff` message: the `ai` bubble
      contains "AI assistant" and not "mpillow team"; the `staff` bubble contains "mpillow team"
      and not "AI assistant"; the join banner appears once, before the `staff` message.
- [ ] A test of `chatStatusLine` and of the unread count with an `ai` last message.
- [ ] The render test asserts the list's accessible name no longer contains "team", and that the
      join banner sits inside a live region.
- [ ] `lib/email/__tests__/support-chat.test.ts` gains a case: an `ai` message renders "AI
      assistant (mpillow)" in both the text and HTML parts, and no "(mpillow team)" for it.
- [ ] `preview` screenshots, desktop and phone, of a chat with a customer message, an AI reply, the
      join banner and a Team reply, and of the past-chats list with an AI last message (sample
      rows in `.claude/skills/preview/fixtures/support-chat.mjs`; sample data).

## Build notes

- `supabase/` changes wait for the owner's review (`scripts/pr-risk.mjs`). You may apply the
  migration yourself (`.claude/rules/migrations.md`); say so in the pull request.
- Writers of these tables are all in `lib/support/chat.ts` and `lib/support/chat-codes.ts`
  (`graphify-out/DATA_LAYER.md`, "support_chats", "support_chat_messages"); none needs a change for
  the new default.
