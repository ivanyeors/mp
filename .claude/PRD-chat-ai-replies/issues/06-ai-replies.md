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
"Talk to the team" control, is slice 07). In this slice one general prompt answers every message;
slice 12 puts the Router and Flags in front of it and slice 13 splits it into Experts. The job is
written as the pipeline from the start (gate, answer, Checker, insert) so those slices add steps
and do not rewrite it.

## Scope

**Migration** `<ts>_support_chat_ai_replies.sql`:

- `support_chats`: `ai_pending_message_id bigint null`, `ai_pending_at timestamptz null`,
  `handoff_reason text null check (handoff_reason in ('customer_asked','staff_replied','switched_off','cap_reached','failed','outside_knowledge','needs_action','customer_upset','order_check','health_question','privacy_request','distress','other_language','other'))`
  (the one list of reasons in the PRD; this slice sets only `failed`, `cap_reached`, `switched_off`,
  `health_question` and `staff_replied`),
  `handed_off_at timestamptz null`; constraints `(ai_pending_message_id is null) = (ai_pending_at is null)`,
  `(handoff_reason is null) = (handed_off_at is null)`, `handoff_reason is null or handler = 'team'`.
- `support_chat_messages`: `ai_expert text null`, `ai_model text null`,
  `ai_input_tokens integer null check (>= 0)`, `ai_output_tokens integer null check (>= 0)`;
  constraint: all four null unless `sender = 'ai'`. A model-written reply has all four; a Fixed
  reply has `ai_expert` (here `fixed:health`) and the other three null.
- Index `support_chat_messages (created_at) where sender = 'ai'` for the monthly and daily figures.
- Function `insert_ai_reply(p_chat_id uuid, p_answers bigint, p_body text, p_expert text, p_model text, p_in int, p_out int) returns bigint`,
  `security definer`, `set search_path = public`, execute granted to `service_role` only. In one
  transaction: `select … from support_chats where id = p_chat_id for update`; return null unless
  `handler = 'ai'`, `status = 'open'`, `ai_pending_message_id = p_answers` and the chat has fewer
  than 200 messages; otherwise insert the `ai` message, set `last_message_at = now()`,
  clear the pending pair, and return the new id.

**Masking** — `lib/support/mask.ts`, pure `maskSensitive(text)`: only clear card numbers (owner,
2026-12-18; rule in the Masking acceptance line) → `[card number removed]`;
`\b[STFGM]\d{7}[A-Z]\b` (case-insensitive) →
`[NRIC removed]`. `addCustomerMessage` and `startChat` store the masked body; the Telegram post and
the preview use it too. Applies to every chat.

**The reply job** — `lib/support/chat-ai.ts`, `replyToCustomer(chatId, messageId)`:

1. Claim: `update support_chats set ai_pending_message_id = $msg, ai_pending_at = now() where id = $chat and handler = 'ai' and status = 'open'`;
   no row → return. (`addCustomerMessage` / `startChat` return the stored message id.)
2. Gate. Read settings (slice 04). Off → hand off `switched_off`. Hand off `cap_reached` when
   this chat's `ai` rows ≥ `repliesPerChat`; when the chat has `CHAT_MAX_MESSAGES - 2` messages or
   more (a full chat must not be a silent discard at step 5); when
   `rateLimitExceeded({ bucket: "support-chat-ai-day", key: "all", windowMs: 86_400_000, max: attemptsPerDay })`;
   or when the same bucket keyed on the chat's lowercased email exceeds `attemptsPerEmailPerDay`.
   Both daily buckets count this attempt whether or not a reply comes of it.
3. Build the request: `system` = role and rules (with the reply format of PRD guardrail 22) + `buildChatKnowledge().text`, one text block with
   `cache_control: { type: "ephemeral" }`; `messages` = the transcript (`customer` → `user`, `ai`
   → `assistant`), merged so roles alternate, starting with `user`. An `ai` chat has no `staff`
   row (the first one moves the Handler), so the job throws if it meets one. After the last
   customer message, append `{ role: "system", content: "Now: <weekday, date, HH:MM>, Singapore time. Team: <open | closed, back …>." }`
   from `teamHours()` (slice 02): the date and time never go in the cached `system` block. Model `DEFAULT_AI_MODEL_ID`, `max_tokens: 2000`,
   `output_config: { effort: "low" }`, `betas: [SERVER_SIDE_FALLBACK_BETA]`, `fallbacks: "default"`
   (as `lib/crm/suggest-message.ts:111`), request options `{ timeout: 20_000, maxRetries: 1, signal }`
   where `signal` aborts 30 s after the job started.
4. Checker — `checkAiReply(text, { knowledge, toolResults })` in `lib/support/chat-checker.ts`,
   pure, returning `{ ok: true } | { ok: false, rule }` from a named list `CHECKER_RULES` (id and a
   plain-words description each; slice 14 shows the list):
   - `stop`: `stop_reason` is `end_turn` (slices 07 and 08 add `tool_use` for tools the request
     offered);
   - `length`: text 1–900 characters (slice 16 allows 1,500 for a two-part reply);
   - `format`: no line starting `#`, no table row (`|…|`), no code fence, no image, no raw HTML
     tag; `length` counts the text without link targets;
   - `claims`: `findClaims(text)` empty and `namesMedicalCondition(text)` false (`lib/claims.ts`);
   - `price`: every `$` amount in the text appears in `knowledge` or in a `toolResults` string;
   - `link`: every link is `[words](target)`; no bare URL. A target is either a path that is in
     `knowledge.links` (slice 05 returns the list of paths the knowledge text carries) or a URL
     that appears in a `toolResults` string. The words are not themselves a URL.

   A `claims` hit → store the health Fixed reply (`FIXED_REPLIES.health` in
   `lib/support/chat-fixed-replies.ts`, moved to `company/chat/flags.md` in slice 12) as the AI
   reply and hand off `health_question`. Any other failed rule → hand off `failed`. Store the rule
   id in `support_chats.handoff_detail text null` (add to the migration) for the figures.
5. `rpc("insert_ai_reply", …)` with summed usage (`input_tokens + cache_read_input_tokens + cache_creation_input_tokens`)
   and `p_expert = 'general'`. Null → discard: the team took over, the chat ended, or a newer
   message is pending (its job answers). A full chat cannot reach here (step 2).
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
- Stale pending: `sweepStaleAiReply(chatId)` hands off `failed` when `ai_pending_at` is older than
  90 s (conditional on the same `ai_pending_at`). Called from `touchChat` (every poll,
  `lib/support/chat.ts:288`), from the leave route before `settleLeave`, and for every chat with a
  stale pending pair from the daily job (`app/api/cron/results-sla/route.ts`), so a customer who
  closed the page is not left with nothing.
- `ChatView` gains `aiTyping` (pending and younger than 90 s), `handoffReason`, `handedOffAt`.
  The poll's `unchanged` answer already carries `chat`, so the indicator and the note update
  without a new message.
- `renderChatRootNotice` (`lib/support/chat-notices.ts:154`) for an `ai` chat adds: "🤖 The AI
  assistant is answering. Reply to any message from this chat to take it over."
- `recordStaffReply` (`lib/support/chat.ts:398`): before inserting the `staff` row, `handOffChat(chat.id, 'staff_replied')`.
  (This is the takeover; slice 07 adds its tests and notice.)

**Page.**

- Typing indicator (three dots in an `ai` bubble) while `chat.aiTyping`, with the visually hidden
  text "AI assistant is typing" in a polite live region, and no animation under
  `prefers-reduced-motion`.
- After `handedOffAt`, a note at that point in the thread: inside Team hours "I've passed this to
  the team. They usually reply within a few minutes."; outside "I've passed this to the team.
  They're back {nextOpening} and will reply here, and by email if you've left." (Team hours from
  slice 02).
- AI variants of slice 02's copy, when the chat's own `handler` is `ai`. Before a chat exists the
  page cannot know its Handler, so the launcher keeps slice 02's neutral copy unless
  `GET /api/support/chat` says every new chat gets the AI (add `ai: boolean` there from the
  settings, `enabled && sharePercent === 100`). At a 25% share nobody is promised an AI they may
  not get: intro "Hi there 👋 You're chatting with the mpillow AI
  assistant. It answers in seconds, and the team can join at any time."; header "AI assistant
  replies in seconds · team {within a few minutes | back …}"; sent note "The AI assistant will
  answer in a few seconds."
- **Usage figures** on the General panel (slice 04): this month's `ai` rows, Handoffs by reason
  (`handoff_reason` with `handed_off_at` this month), estimated cost with `tokenCostUsd`.

**Showing an AI reply** (guardrails 22 to 24). `AiReplyBody` in `components/support/`: `react-markdown`
(already a dependency) with `allowedElements` `p`, `strong`, `ul`, `ol`, `li`, `a`, `br` and
`unwrapDisallowed`, used for `ai` rows only; `customer` and `staff` rows keep
`whitespace-pre-wrap` plain text (`support-chat-parts.tsx:112`). A link whose target starts with
`/` renders through the localized `Link` (the chat's own language prefix) in the same tab; check
the chat stays open across the page change and, if it does not, open it in a new tab. Any other
target renders with `target="_blank" rel="noopener noreferrer"`. The same text goes elsewhere as:

- transcript email: the same subset as HTML, internal paths made absolute on the site's origin;
- Telegram and the past-chats preview: plain text, a link written as "words: full URL", bold marks
  removed (one function, `aiReplyAsPlainText`).

## Acceptance criteria

- [ ] **Off means no call.** With settings off, a test runs `replyToCustomer` with the fake client
      (`lib/ai/__tests__/fake-claude.ts`) and asserts zero `messages.create` calls and
      `handoff_reason = 'switched_off'`. With the chat's Handler `team`, zero calls and no update.
- [ ] **Masking.** Only clear card numbers (owner, 2026-12-18). A candidate is a run of digit
      groups joined by a separator: one to three spaces or tabs; a single dash or dot with up to one
      space on each side; or one line break with optional spaces or tabs around it (a blank line
      ends the run). A window is one or more whole
      consecutive groups totalling 13–19 digits; it is masked when it passes Luhn, so a single
      unbroken group of 13–19 digits is judged whole and never by its inner sub-windows. Every
      aligned window is tested (no skipping ahead after a hit) and the union of passing windows is
      masked; a window never starts or ends inside a group. So `4111 1111 1111 1111`,
      `4111-1111-1111-1111`, `4111  1111  1111 1111`, `4111 - 1111 - 1111 - 1111`, a card over
      three lines (also with spaces around the breaks), and the card in
      `Order ref 1234567890123456\n4111 1111 1111 1111` are masked, and `s1234567d` is replaced;
      `MP-20261217-0042`, `MP-20261217-0042\n9123 4567`, `MP-20261217-0042  9123 4567`,
      `9123 4567 8123 4568`, `9123 4567 - 8123 4568` and
      `1234 5678 9012 3456` are left as typed. Accepted by the owner: a card with a stray digit glued
      onto a group (`124111 1111 1111 1111`, `5500 0000 0000 00041`) is not masked (in
      `4111 1111 1111 11112` an unrelated 13-digit window passes, leaving `4111` visible), and a lone
      unbroken 16-digit reference that passes Luhn is masked. `lib/support/__tests__/mask.test.ts`
      holds each case and a seeded brute-force oracle. The stored customer row and the Telegram
      post are masked.
- [ ] **Failure is a Handoff.** The client throwing `Anthropic.APIError`, an abort at the deadline,
      `stop_reason: "refusal"`, `"max_tokens"` and an empty text each leave no `ai` row and set
      `handler = 'team'`, `handoff_reason = 'failed'`.
- [ ] **Health is not a failure.** A model reply containing "relieves neck pain" stores one `ai`
      row whose body is the health Fixed reply with `ai_model` null, and sets
      `handoff_reason = 'health_question'`. `findClaims()` on every Fixed reply is empty (fails a
      Fixed reply that itself says "pain relief").
- [ ] **Checker.** `checkAiReply` unit tests: "$99" with no "$99" in the knowledge fails `price`;
      "$99" present in a tool result passes; `https://example.com/x` fails `link`;
      `https://mpillow.com/faq` and a tracking URL present in a tool result pass.
- [ ] **Date and time.** The request's last message is the `system` "Now: …" line with the
      Singapore date; the cached `system` block is byte-identical across two jobs a minute apart
      (fails a version that puts the time in the prefix).
- [ ] **Pre-chat copy.** With share 25, `GET /api/support/chat` returns `ai: false` and the
      launcher shows the neutral copy; with share 100, `ai: true`.
- [ ] **Caps.** With `repliesPerChat = 2` and two `ai` rows, the next message makes no call and
      sets `cap_reached`; the site and per-email daily caps likewise with a stubbed
      `rateLimitExceeded`; a failed attempt still counts toward both daily buckets; a chat at 198
      messages hands off `cap_reached` with no call.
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
      does not. With no poll at all, the leave route and the daily job each hand a stale chat off.
- [ ] **Prompt shape.** The request's `system` contains the Chat knowledge and carries
      `cache_control`; `tools` is absent; no message has a `staff` line; `messages` contain no `customers`, `orders` or other
      personal table read (the job makes no such read: assert with the fake database's query log).
- [ ] **Telegram.** The AI reply is posted as a reply to the customer message's Telegram id, and a
      staff reply to that AI post is recorded on the same chat (`chatIdForTelegramMessage`).
- [ ] `preview` screenshots, desktop and phone: the typing indicator, a chat with two AI replies,
      and the handed-off note inside and outside Team hours (sample rows; no model is called in
      preview).

- [ ] **Links.** A reply with `[Book a fitting](/book)` where `/book` is in `knowledge.links`
      passes; the same with `/free-pillow`, a bare `https://mpillow.com/book`, or
      `[mpillow.com/book](https://evil.example)` is discarded with rule `link`.
- [ ] **Rendering.** An `ai` row with a list, bold and an internal link renders `ul`, `strong` and
      an `a` whose `href` carries the language prefix; the same text in a `customer` row and a
      `staff` row renders as literal characters with no `a`. `<img>` and `<script>` in an `ai` row
      render nothing.
- [ ] `aiReplyAsPlainText("**Ready** [Track your parcel](https://t.example/1)")` is
      `"Ready Track your parcel: https://t.example/1"`.
- [ ] `preview` screenshots, desktop and phone, of an AI reply with a numbered list, a bold fact
      and an internal link, and of a one-line reply with no formatting (sample data).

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
