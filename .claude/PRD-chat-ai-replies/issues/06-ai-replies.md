# 06 — AI replies from the Chat knowledge

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 02, 03, 04, 05
**User stories:** 1, 8, 9
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

In a chat whose Handler is `ai`, each customer message gets a grounded AI reply within seconds,
delivered by the existing poll, posted to Telegram, never inserted after the team has the chat, and
never silently missing. No personal data is read and no tools exist yet; a failure or ceiling
hands the chat to the team with a minimal Handoff (the full Handoff, with Telegram notice and the
"Talk to the team" control, is slice 07).

## Scope

**Migration** `<ts>_support_chat_ai_replies.sql`:

- `support_chats`: `ai_pending_message_id bigint null`, `ai_pending_at timestamptz null`,
  `handoff_reason text null check (handoff_reason in ('customer_asked','ai_decided','failed','cap_reached','switched_off','staff_replied'))`,
  `handed_off_at timestamptz null`; constraints `(ai_pending_message_id is null) = (ai_pending_at is null)`,
  `(handoff_reason is null) = (handed_off_at is null)`, `handoff_reason is null or handler = 'team'`.
- `support_chat_messages`: `ai_model text null`, `ai_input_tokens integer null check (>= 0)`,
  `ai_output_tokens integer null check (>= 0)`; constraint: all three null unless `sender = 'ai'`.
- Index `support_chat_messages (created_at) where sender = 'ai'` for the monthly and daily figures.
- Function `insert_ai_reply(p_chat_id uuid, p_answers bigint, p_body text, p_model text, p_in int, p_out int) returns bigint`,
  `security definer`, `set search_path = public`, execute granted to `service_role` only. In one
  transaction: `select … from support_chats where id = p_chat_id for update`; return null unless
  `handler = 'ai'`, `status = 'open'`, `ai_pending_message_id = p_answers` and the chat has fewer
  than 200 messages; otherwise insert the `ai` message, set `last_message_at = now()`,
  clear the pending pair, and return the new id.

**Masking** — `lib/support/mask.ts`, pure `maskSensitive(text)`: Luhn-valid runs of 13–19 digits
(spaces or dashes between) → `[card number removed]`; `\b[STFGM]\d{7}[A-Z]\b` (case-insensitive) →
`[NRIC removed]`. `addCustomerMessage` and `startChat` store the masked body; the Telegram post and
the preview use it too. Applies to every chat.

**The reply job** — `lib/support/chat-ai.ts`, `replyToCustomer(chatId, messageId)`:

1. Claim: `update support_chats set ai_pending_message_id = $msg, ai_pending_at = now() where id = $chat and handler = 'ai' and status = 'open'`;
   no row → return. (`addCustomerMessage` / `startChat` return the stored message id.)
2. Read settings (slice 04). Off → hand off `switched_off`. Count this chat's `ai` rows ≥
   `repliesPerChat`, or `rateLimitExceeded({ bucket: "support-chat-ai-day", key: "all", windowMs: 86_400_000, max: repliesPerDay })`
   → hand off `cap_reached`.
3. Build the request: `system` = role and rules + `buildChatKnowledge().text`, one text block with
   `cache_control: { type: "ephemeral" }`; `messages` = the transcript (`customer` → `user`, `ai`
   and `staff` → `assistant`, staff lines prefixed "[mpillow team, <name>]"), merged so roles
   alternate, starting with `user`. Model `DEFAULT_AI_MODEL_ID`, `max_tokens: 2000`,
   `output_config: { effort: "low" }`, `betas: [SERVER_SIDE_FALLBACK_BETA]`, `fallbacks: "default"`
   (as `lib/crm/suggest-message.ts:111`), request options `{ timeout: 20_000, maxRetries: 1, signal }`
   where `signal` aborts 30 s after the job started.
4. Check the answer: `stop_reason` must be `end_turn`; text 1–1,500 characters; `findClaims(text)`
   empty and `namesMedicalCondition(text)` false (`lib/claims.ts`). Anything else → hand off
   `failed`.
5. `rpc("insert_ai_reply", …)` with summed usage (`input_tokens + cache_read_input_tokens + cache_creation_input_tokens`).
   Null → discard (the team took over, the chat ended, a newer message is pending, or it is full).
6. Post to Telegram: `replyInGroup(renderAiReply(chat, text), customerMessage.telegram_message_id ?? chat.telegram_root_message_id)`
   (`lib/telegram/bot-api.ts:117`); store the returned id with `setTelegramId`.
7. Finally, whatever happened: clear the pending pair if it is still this message's
   (conditional update), then `settleLeave(chatId)`.

**Minimal Handoff** (`handOffChat(chatId, reason)` in `lib/support/chat.ts`):
`update … set handler = 'team', handoff_reason = $reason, handed_off_at = now(), ai_pending_message_id = null, ai_pending_at = null where id = $chat and handler = 'ai'`.
Slice 07 adds the Telegram notice to this same function.

**Wiring.**

- `app/api/support/chat/route.ts` and `app/api/support/chat/[id]/messages/route.ts`: after the
  message is stored and the response is built, `after(() => replyToCustomer(chat.id, message.id))`
  when `chat.handler === 'ai'`; `export const maxDuration = 60` on both.
- `settleLeave` (`lib/support/chat.ts:301`): skip while a pending reply is younger than 90 s.
- Stale pending: `touchChat` (called by every poll, `lib/support/chat.ts:288`) hands off `failed`
  when `ai_pending_at` is older than 90 s (conditional on the same `ai_pending_at`).
- `ChatView` gains `aiTyping` (pending and younger than 90 s), `handoffReason`, `handedOffAt`.
  The poll's `unchanged` answer already carries `chat`, so the indicator and the note update
  without a new message.
- `renderChatRootNotice` (`lib/support/chat-notices.ts:154`) for an `ai` chat adds: "🤖 The AI
  assistant is answering. Reply to any message from this chat to take it over."
- `recordStaffReply` (`lib/support/chat.ts:398`): before inserting the `staff` row, `handOffChat(chat.id, 'staff_replied')`.
  (This is the takeover; slice 07 adds its tests and notice.)

**Page.**

- Typing indicator (three dots in an `ai` bubble) while `chat.aiTyping`.
- After `handedOffAt`, a note at that point in the thread: inside Team hours "I've passed this to
  the team. They usually reply within a few minutes."; outside "I've passed this to the team.
  They're back {nextOpening} and will reply here, and by email if you've left." (Team hours from
  slice 02).
- AI variants of slice 02's copy, when the chat's `handler` is `ai` (or, before a chat exists, when
  `GET /api/support/chat` says AI replies are on for new chats; add `ai: boolean` there from the
  settings, `enabled && sharePercent > 0`): intro "Hi there 👋 You're chatting with the mpillow AI
  assistant. It answers in seconds, and the team can join at any time."; header "AI assistant
  replies in seconds · team {within a few minutes | back …}"; sent note "The AI assistant will
  answer in a few seconds."
- **Usage figures** on the General panel (slice 04): this month's `ai` rows, Handoffs by reason
  (`handoff_reason` with `handed_off_at` this month), estimated cost with `tokenCostUsd`.

## Acceptance criteria

- [ ] **Off means no call.** With settings off, a test runs `replyToCustomer` with the fake client
      (`lib/ai/__tests__/fake-claude.ts`) and asserts zero `messages.create` calls and
      `handoff_reason = 'switched_off'`. With the chat's Handler `team`, zero calls and no update.
- [ ] **Masking.** `maskSensitive` replaces `4111 1111 1111 1111`, `4111-1111-1111-1111` and
      `s1234567d`; it leaves `MP-20261216-0042` (an order number), `9123 4567` (a phone), and
      `1234 5678 9012 3456` (16 digits, fails Luhn). The stored customer row and the Telegram post
      are masked.
- [ ] **Failure is a Handoff.** The client throwing `Anthropic.APIError`, an abort at the deadline,
      `stop_reason: "refusal"`, `"max_tokens"`, an empty text, and a reply containing "relieves neck
      pain" each leave no `ai` row and set `handler = 'team'`, `handoff_reason = 'failed'`.
- [ ] **Caps.** With `repliesPerChat = 2` and two `ai` rows, the next message makes no call and
      sets `cap_reached`; the daily cap likewise with a stubbed `rateLimitExceeded`.
- [ ] **Never after the team** (SQL, against real Postgres:
      `supabase/tests/chat-ai-replies/assert-06-ai-reply.sql`): `insert_ai_reply` returns null and
      inserts nothing when `handler = 'team'`, when `status = 'ended'`, when the pending id is a
      different message, and at 200 messages; and with two dblink sessions, a `handOffChat`-style
      update holding the row lock makes a concurrent `insert_ai_reply` wait and then return null.
- [ ] **Newer message wins.** Two jobs for messages 1 then 2: job 1's insert returns null, job 2's
      reply is stored; exactly one `ai` row.
- [ ] **Leaving.** A test: the customer leaves while a reply is pending; `settleLeave` at 15 s
      sends nothing; the job's final `settleLeave` sends one `left` transcript that includes the AI
      reply. A second call sends nothing (`nothing_new`).
- [ ] **Stale pending.** A poll 91 s after `ai_pending_at` hands off `failed` once; a poll at 89 s
      does not.
- [ ] **Prompt shape.** The request's `system` contains the Chat knowledge and carries
      `cache_control`; `tools` is absent; `messages` contain no `customers`, `orders` or other
      personal table read (the job makes no such read: assert with the fake database's query log).
- [ ] **Telegram.** The AI reply is posted as a reply to the customer message's Telegram id, and a
      staff reply to that AI post is recorded on the same chat (`chatIdForTelegramMessage`).
- [ ] `preview` screenshots, desktop and phone: the typing indicator, a chat with two AI replies,
      and the handed-off note inside and outside Team hours (sample rows; no model is called in
      preview).

## Build notes

- Run the `statechart` skill on the reply job before building: states of `handler` ×
  pending × `status`, events customer message, job claim, job insert, Team reply, end, leave,
  stale poll. The rule to check: no `ai` row is inserted after `handler` became `team` or after the
  chat ended. Attach the report to the pull request.
- `supabase/` changes wait for the owner. The function is new SQL with `security definer`: grant
  execute to `service_role` only and revoke from `public`, `anon`, `authenticated`.
- This slice spends real API money only when someone chats with the switch on. Tests use the fake
  client; do not call the real API from tests.
- Lint: product code has no comments except `ponytail:`; explain the 90-second window in a constant
  name (`STALE_AI_REPLY_MS`), not a comment.
