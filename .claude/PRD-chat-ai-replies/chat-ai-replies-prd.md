# PRD: AI replies in the website chat, with a clear handoff to the team

Status: Draft, reviewed against the code on 2026-12-16 (owner decisions taken 2026-12-15; nothing
built)

## Problem Statement

The **Website chat** (the chat on every marketing page, `components/support/`, stored in
`support_chats` and `support_chat_messages`) promises "a real person replies here"
(`support-chat-window.tsx:414`) and "usually reply within a few hours"
(`support-chat-launcher.tsx:51`, `support-chat-parts.tsx:30`, `support-chat-window.tsx:437`).
Staff answer from the Telegram measurements group (`MP_CONFIG_TELEGRAM_CHAT_ID`), so a customer
asking "which size fits me?" at 9 pm waits until morning for an answer that is already published
on the site. Customers cannot tell who is answering, and the WhatsApp card beside the chat
(`support-chat-launcher.tsx:149`) makes no claim about speed, so the slower channel looks equal
to the faster one.

## Solution

1. **An AI assistant answers first, in seconds.** After the customer's email is verified (as
   today), each customer message in an AI-handled chat gets an **AI reply** written by Claude from
   the **Chat knowledge**: the published Mpillow facts, FAQ, shipping and no-refund policy, prices,
   locations and **Team hours**. A **Customer** can also ask about their own orders,
   appointments, Returns and points; the AI reads those through read-only lookups that the server
   binds to the chat's `customer_id`.
2. **The team takes over on request or when the AI should not answer.** A **Handoff** posts
   `🙋 NEEDS A PERSON` to the Telegram group under the chat's thread, with a reason and, when the AI
   handed off, its summary. From the first **Team reply** the AI stays silent for the rest of that
   chat.
3. **Every reply says who wrote it**, on the page, in the past-chats list, in the transcript email
   and in Telegram.
4. **Honest speed.** The chat says the assistant replies in seconds and the team within a few
   minutes during Team hours. Outside them it says when the team is next in. The WhatsApp card
   says "usually replies within a few hours".
5. **Privacy by construction.** The model never chooses whose data to read, sees only whitelisted
   fields, cannot change anything, and chats are deleted 12 months after their last message.

## Owner decisions (2026-12-15)

1. Email verification stays mandatory before the first message, for everyone
   (`app/api/support/chat/route.ts` already refuses a start without a session, a redeemed code or a
   previous chat's token).
2. Team hours are the Appointments weekly availability: `appointments_availability` in
   `site_settings`, read with `getAppointmentSettings()` (`lib/appointments/settings-store.ts:26`),
   shape `WeeklyAvailability` (`lib/appointments/settings.ts:8`: seven days, Sunday first, windows
   of `"HH:MM"` in Singapore time).
3. Chats are deleted 12 months after their last message (`support_chats.last_message_at`). The
   emailed transcript is the customer's own copy.
4. The AI uses the platform's existing Claude credentials and client (`claudeClient()`,
   `lib/ai/claude.ts:68`).

## Who can ask what

Everyone in the chat has a verified email. A **Customer** here means the chat has a
`customer_id`. Today that is set only when the chat was started signed in, or when a signed-in
customer later opens the chat list (`listCustomerChats`, `lib/support/chat.ts:360`, adopts chats
with the same email). Slice 08 also sets it at start when the verified email matches a `customers`
row (Question 1).

| | Verified email, no `customer_id` | Customer |
|---|---|---|
| AI answers | Sizing and fit, product differences (Mpillow Basic, Mpillow Premium, Mbolster), how a fitting works, locations and their addresses, Team hours, shipping timelines, the no-refund policy and its alternatives, the 10-year fillings warranty, published prices and service fees | The same, plus their own order status and tracking, upcoming appointments, Return status, points balance |
| AI hands off | Booking or changing a fitting, anything the Chat knowledge does not cover | The same, plus pillow adjustments, order or address changes, a Return or exchange request, complaints, anything about a charge |
| AI never does | Read any person's data | Show another person's data; reveal address, phone, payment details, `internal_notes`, CRM notes, costs |

Refunds: Mpillow gives no refunds on any product (**No-refund policy**, CONTEXT.md, owner
2026-12-14). The AI states that policy and its alternatives from the Chat knowledge; it never says
a refund is possible, and a customer who still wants one is handed off. A cancelled visit's fee
refund is a service-fee matter and is also handed off.

## User stories

1. As a visitor, I get an answer to a sizing question within seconds at any hour.
2. As a visitor, I can see whether a reply came from the AI assistant or a named team member.
3. As a visitor, I can ask for a person at any point and I am told when they will reply.
4. As a Customer, I can ask "where's my order?" and get my own order's status and tracking link.
5. As a Customer, I never see another person's details, whatever I type.
6. As Staff, I see every chat in Telegram with the AI's replies, and a marked notice when a chat
   needs a person, with a summary so I do not re-ask.
7. As Staff, my Telegram reply takes the chat over and the AI stops replying in it.
8. As the Owner, I can turn AI replies off at once, and the chat falls back to today's behaviour.
9. As the Owner, I can see how many chats the AI handed off this month and why, and what the AI
   replies cost.
10. As a visitor, I can read what the assistant does with my messages before I rely on it.

## Guardrails

Enforced in code, outside the model, unless marked (prompt).

1. **Server-set identity.** Lookup tools take no input at all (`input_schema` with no properties,
   `additionalProperties: false`, `strict: true`). The server closes over the chat's
   `customer_id`. A chat without one is given no lookup tools.
2. **Field whitelist.** Each lookup maps rows to a named output type listing only: order number,
   status label, order date, item names and quantities, courier, tracking link, shipped and
   delivered dates; appointment kind, start time, location name; Return reference, its order
   number, resolution, status label, dates; points available and pending. Never address, phone,
   email, payment details, totals, `internal_notes`, `notes`, CRM notes or costs.
3. **Read-only.** No tool writes. Bookings, cancellations, Returns, exchanges and edits are
   Handoffs.
4. **Grounded or handed off.** Policy, price and product facts come only from the Chat knowledge
   (slice 05). When it does not cover the question, the AI says so and calls `hand_off` (prompt,
   checked by the test set).
5. **No promises.** No discounts, exceptions, delivery dates beyond the published timelines, or
   refunds (prompt + test set; the No-refund policy is in the Chat knowledge).
6. **No medical claims.** Comfort, fit and sizing only. Every AI reply is run through
   `findClaims()` (`lib/claims.ts:51`) and `namesMedicalCondition()` (`lib/claims.ts:55`) before it
   is stored; a hit discards the reply and hands off (code + prompt + test set).
7. **Sensitive strings masked before storing and before the model.** Card-number-like strings
   (13 to 19 digits, spaces or dashes allowed, passing the Luhn check) and NRIC/FIN-like strings
   (`[STFGM]\d{7}[A-Z]`, any case) in a customer message are replaced with `[card number removed]`
   / `[NRIC removed]` before the row is inserted, in every chat, AI or not.
8. **Customer text and lookup results are data.** They enter as user content and `tool_result`
   blocks, never in the system prompt.
9. **Ceilings.** At most N AI replies per chat and M AI replies per day across the site (both
   settings); at most 3 model calls per reply (tool rounds); a 30-second deadline per reply. Past
   any of them, the chat hands off. The existing per-IP rate limits stay.
10. **Off switch.** One setting on the General page. Off means no model call anywhere in the chat
    path; an AI-handled chat that receives a message while off is handed off with reason
    `switched_off`.
11. **The AI never claims to be a person** and says it is an AI when asked (prompt + test set).

## Implementation decisions

- **Messages API with our own short loop** on `claudeClient()`, model `DEFAULT_AI_MODEL_ID`
  (`lib/ai/models.ts:116`, Claude Opus 5.5, the only model listed). Follow the call shape of
  `lib/crm/suggest-message.ts:111`: `client.beta.messages.create` with
  `betas: [SERVER_SIDE_FALLBACK_BETA]`, `fallbacks: "default"`, `output_config: { effort: "low" }`.
  Opus 5.5 rejects forced `tool_choice` (`any`/`tool`): use `auto` with `strict: true` tools and
  steer from the prompt. Per-request options `{ timeout: 20_000, maxRetries: 1 }` override the
  client's 45-second, 2-retry defaults (`lib/ai/claude.ts:74`), which could otherwise take over two
  minutes. `stop_reason` `refusal` or `max_tokens` is a failure. The system prompt plus the Chat
  knowledge is one `cache_control: { type: "ephemeral" }` block; the transcript follows.
- **When the reply is made.** The customer's POST (`app/api/support/chat/route.ts` for the first
  message, `app/api/support/chat/[id]/messages/route.ts` after) stores the message and returns as
  today; it then schedules the reply with `after()` from `next/server`, the pattern
  `app/api/support/chat/[id]/leave/route.ts:19` already uses. Both routes get
  `export const maxDuration = 60`. The page's existing 3-second poll (`POLL_VISIBLE_MS`,
  `components/support/use-support-chat.ts:8`) delivers the reply.
- **One reply per turn, never after the team.** `support_chats.ai_pending_message_id` names the
  customer message being answered and `ai_pending_at` when. A new customer message overwrites both,
  so a slower job for an older message is discarded and the newer job answers the whole
  transcript. The reply is inserted by one SQL function, `insert_ai_reply`, that locks the chat
  row and inserts only if `handler = 'ai'`, `status = 'open'`, the pending id still matches and
  the chat has fewer than `CHAT_MAX_MESSAGES` (200, `lib/support/chat.ts:10`) messages. AI replies
  count toward that cap; the per-chat AI cap (default 20) keeps a chat well under it.
- **Sender.** `support_chat_messages.sender` gains `ai`. Team replies stay `staff`. Handoff notices
  are not messages: they are chat state (`handler`, `handoff_reason`, `handed_off_at`) that the
  page renders as a note.
- **Handler.** `support_chats.handler` is `ai` or `team`, decided when the chat starts (switch on,
  Claude configured, and the chat in the rollout: its email is a test email or its id falls in the
  rollout share). It moves `ai → team` once, on a Handoff or the first Team reply, and never back.
  Every move is a conditional update (`… where handler = 'ai'`), so it takes the same row lock as
  `insert_ai_reply`. Check the flow with the `statechart` skill before building slice 07.
- **Failure.** A model error, refusal, timeout, deadline, cap, claims hit or a pending reply older
  than 90 seconds (the function was killed) is a Handoff with reason `failed` or `cap_reached`,
  never a silent gap.
- **Leaving the page.** Today `settleLeave` (`lib/support/chat.ts:301`) emails a `left` transcript
  15 seconds after the pagehide beacon. It now skips while an AI reply is pending, and every reply
  job ends by calling it, so the transcript includes the AI reply and goes once
  (`emailTranscriptIfNew` already claims by message count).
- **Telegram.** Every customer message still posts to the group (`postCustomerMessage`,
  `lib/support/chat.ts:179`). Each AI reply is posted as a reply to the customer message it
  answers, prefixed `🤖 #REF AI assistant`, and its Telegram id is stored on the `ai` row, so a
  staff reply to it finds the chat (`chatIdForTelegramMessage`, `lib/support/chat.ts:383`). The
  Handoff notice's id is stored on the chat (`handoff_telegram_message_id`) so a reply to it works
  too.
- **Settings.** Stored in `site_settings` under `support_chat_ai_*` keys, following the AI writing
  pattern exactly: pure parse/serialise and a zod schema (`lib/ai/writing-settings.ts`), a reader
  that fails closed (`lib/ai/settings.ts:17`), a `PUT` route guarded by
  `requireAdminContext("api-configs")` and audited (`app/api/settings/ai-writing/route.ts`), and a
  panel on the General page (`app/[lang]/settings/general/page.tsx`). Default: off.
- **Usage.** Each `ai` row stores `ai_model`, `ai_input_tokens` (uncached + cache read + cache
  write, summed over the reply's calls) and `ai_output_tokens`. The General panel shows this
  month's AI replies, Handoffs by reason and an estimated cost with `tokenCostUsd`
  (`lib/ai/models.ts:126`). AI chat usage is not written to `admin_audit_log`: that log needs an
  admin actor (`recordAdminAction`), and a chat reply has none.
- **Retention.** The daily job (`app/api/cron/results-sla/route.ts`, the only daily cron besides
  appointment reminders in `vercel.json`; ADR 0030 says to add runners there, not a third cron)
  deletes chats whose `last_message_at` is over 12 months old; messages cascade
  (`on delete cascade`).
- **Anthropic.** Chat text and whitelisted lookup results are sent to Anthropic's API, processed
  outside Singapore (no Singapore `inference_geo`), deleted by Anthropic within 30 days, and not
  used for training.
- **No money path.** No slice changes a file listed in `.claude/rules/money.md`. The Returns
  reader lives in `lib/support/`, not `lib/rma/` (which is a money path); prices are read through
  existing readers without editing `lib/pricing/`. If a slice finds it must edit one, it says so in
  the pull request and gets the `reviewer` check.

## Out of scope (v1)

- AI replies on WhatsApp, Facebook, Instagram or TikTok messages.
- Any write action by the AI (booking, rescheduling, Returns).
- Images or attachments in the chat.
- An Admin Panel inbox for website chats; Telegram stays the staff surface.
- Languages other than English (the chat components are English-only today).
- The `/guides/*` articles as Chat knowledge (long SEO text; one topic is neck pain, too close to
  the claims line). Revisit after the test set.

## Questions for the owner

These change the design and could not be settled from the code.

1. **Is a code-verified email that matches a `customers` row enough to show that customer's
   orders?** The chat's code (`lib/support/chat-codes.ts`) proves the address the same way the
   email sign-in does, and `listCustomerChats` already joins chats to an account by email. If yes,
   slice 08 sets `customer_id` at start; if no, lookups are for signed-in chats only. Proposed:
   yes.
2. **Who may answer a website chat from Telegram?** Today any non-bot member of the group whose
   reply quotes a chat message reaches the customer (`isChatReplyCandidate`,
   `lib/support/chat-telegram.ts:82`); there is no permission check. A Message card reply needs
   "Answer customer messages" (`telegram.social-inbox-reply`, checked with
   `authorizeTelegramAction` in `lib/social-inbox/telegram-handler.ts:65`). With AI replies, a
   stray reply also takes the chat away from the AI. Proposed: require the same permission
   (slice 07).
3. **Copies that outlive the 12-month deletion.** Every chat message is also in the Telegram group,
   and every transcript email is copied to the support inbox (`chatTranscriptRecipients`,
   `lib/email/support-chat.ts:69`). Deleting the database rows leaves both. Accept that and say so
   in the privacy policy, or set a separate rule for them?
4. **Do Appointments blocked ranges close the team?** `appointments_blocked_ranges` holds dates no
   fitting can be booked (holidays, closures). Team hours could follow the weekly availability only
   (your decision as worded) or also treat a blocked range as closed. Proposed: weekly
   availability only.
5. **PDPA overseas transfer.** Whether Anthropic's Data Processing Addendum meets PDPA's transfer
   obligation for chat text and the whitelisted fields is a legal judgement. It must be recorded
   before slice 11's public step.

## Verified against code (2026-12-16)

The first draft was written from a secondhand map. Corrections:

- **Customer linking.** The draft said a verified email matching a `customers` row makes the chat
  a Customer's. It does not: `startChat` (`lib/support/chat.ts:211`) sets `customer_id` only for a
  signed-in start. Slice 08 adds the match.
- **Order reader.** `lib/shop/customer-orders.ts` reads through the signed-in user's RLS session
  (`createSupabaseServerClient`) and returns address, phone, email and notes. It cannot serve a
  chat without a session and is not a whitelist. Slice 08 adds service-role readers filtered on
  `customer_id`, as the RLS policy does (`0039_customer_order_rls.sql:38`).
- **Returns reader.** No customer-scoped Returns reader exists; the only list is the staff CRM
  timeline (`lib/crm/timeline/sources/returns.ts`). Slice 08 adds one in `lib/support/`.
- **Appointments reader.** `listMyBookings` (`lib/appointments/my-bookings.ts:85`) needs the
  appointment settings and location names and calls Google Calendar; it can report
  `calendarUnavailable`.
- **Refunds.** The draft listed refunds as something the AI hands off and "returns policy" as a
  topic. The No-refund policy (2026-12-14) applies; customer Returns ask only for exchange or
  replacement.
- **Chat knowledge sources** are named (slice 05). The shipping and refund policy is JSX in
  `components/marketing/returns-warranty-page.tsx`, not data; slice 05 moves its facts into one
  module both the page and the chat read. `loadServiceCopyValues` swallows read errors and returns
  default fees, so the chat must not use it.
- **Delivery.** The draft did not say how a reply is made after the POST on Vercel. It is `after()`
  with `maxDuration = 60` and a 30-second deadline, a pending marker, and one locked insert.
- **Telegram threading.** Notices that are not stored messages (the ended note) cannot be replied
  to. AI replies and the Handoff notice store their Telegram ids so replies to them find the chat.
- **Transcript email.** `speaker()` (`lib/email/support-chat.ts:88`) labels anything not from the
  customer as `<name> (mpillow team)`; an `ai` row would have read as "mpillow (mpillow team)".
  Slice 03 labels it "AI assistant (mpillow)".
- **Other places that assume two senders:** the unread badge counts `staff` only
  (`support-chat-engine.tsx:39`), the past-chats list prints "You:" for anything not `staff`
  (`support-chat.tsx:143`), and the status line (`support-chat-parts.tsx:29`). Slice 03 covers
  them.
- **Hardcoded copy also at** `support-chat-launcher.tsx:75` ("Your message goes straight to our
  team") and `support-chat-window.tsx:441`.
- **Spend cap.** The existing AI usage log is `admin_audit_log`, which needs an admin actor. The
  chat stores token counts on its own rows instead, and the daily cap counts replies with the
  shared `rateLimitExceeded` store (`lib/rate-limit.ts:31`).
- **Rollout step 1.** "Staff accounts only" cannot be detected in the chat; a Test emails list
  replaces it.
- **Retention job.** There is no third cron; the deletion is a runner in the daily job.
- **Telegram staff replies** have no permission check (Question 2).
- **Masking** applies to every chat, not only AI ones, so no card number is stored.
- **Slices.** Split from 7 into 11 so each fits one pull request: Team hours copy and AI labels are
  separate; settings, Chat knowledge and the 12-month deletion are their own slices.

## Research

Sources and what was verified are in `research.md`.
