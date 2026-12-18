# AI replies in the Website chat, with a Handoff to the team

Status: Proposed (owner decisions 2026-12-15 and 2026-12-17; PRD `chat-ai-replies`). Nothing is
built yet. The decisions are the owner's; the record waits for the owner to read it.

The terms (**Website chat**, **AI reply**, **Team reply**, **Handler**, **Handoff**, **Chat
knowledge**, **Router**, **Expert**, **Composer**, **Checker**, **Flag**, **Fixed reply**, **Fixed
line**, **Team hours**, **Chat topic**, **Generic question**, **Theme**) are defined in `CONTEXT.md`, "Website chat".

## Context

The **Website chat** (`components/support/`, stored in `support_chats` and
`support_chat_messages`) promises "a real person replies here" and "usually reply within a few
hours". Staff answer from the Telegram measurements group, so a customer asking "which size fits
me?" at 9 pm waits until morning for an answer that is already published on the site. Customers
cannot tell who is answering.

## Decision

An AI assistant answers first, in seconds, from the **Chat knowledge**, and hands the chat to the
team when it should not answer. From the first **Team reply** the AI stays silent in that chat.
Every reply says who wrote it.

### Owner decisions (2026-12-15)

1. **Email verification stays mandatory** before the first message, for everyone.
2. **Team hours are the Appointments weekly availability** (`appointments_availability`, read
   with `getAppointmentSettings()`, Singapore time). There is no separate chat schedule.
3. **Chats are deleted 12 months after their last message** (`support_chats.last_message_at`),
   by a runner in the existing daily job. The emailed transcript is the customer's own copy.
4. **The AI uses the platform's existing Claude credentials and client** (`claudeClient()`).

### Answers to the PRD's questions (owner, 2026-12-17)

1. **A code-verified email that matches a `customers` row links the chat to that Customer**,
   with lookups only when the email was proven in the last 24 hours (guardrail 19).
2. **A Telegram reply to a Website chat needs "Answer customer messages"**
   (`telegram.social-inbox-reply`), the same permission as a Message card reply.
3. **Copies outlive the 12-month deletion, and the privacy policy says so.** The Telegram group
   and the support inbox keep their copies. The question offered two options and the answer was
   "yes for all", read as "accept and state it"; the owner is to confirm if a separate rule was
   meant.
4. **An Appointments blocked range counts as the team being closed.**
5. **The owner gave the go-ahead on the overseas transfer to Anthropic.** Which document it rests
   on (Anthropic's Data Processing Addendum) and the date are added here by PRD slice 09, before
   the public rollout step.
6. **All six Fixed replies and both Fixed lines were approved as written** in the PRD, "Fixed
   replies (approved 2026-12-17)". The distress reply's numbers were checked the same day: 995
   (SCDF emergency medical services) and 1767 (Samaritans of Singapore, 24 hours).
7. **The owner writes the missing FAQ entries.** Until each exists its topic is a Handoff.

Later on 2026-12-17 the owner also decided:

- **The Router understands intent** and returns up to two parts, each for one Expert. A message
  with two topics is answered by both Experts and merged by a **Composer**, not handed off.
- **An unclear message gets one question back** (the `clarify` Fixed line), not a Handoff.
- **Every model step runs on Claude Opus 5.5** (Router, Experts, Composer, the test set's grader).
  No second model is added to `AI_MODELS`.
- **One reply format** for every Expert and the Composer (guardrail 22).
- **Trade-off accepted:** a Composer rewrites text the Checker passed, which an independent review
  ranked below sending two separate replies. Guardrail 21 answers that risk.

### Guardrails

Code means enforced outside the model; prompt means the model is told and the test set checks it.
The numbers are the PRD's.

| # | Guardrail | Where |
|---|---|---|
| 1 | Lookup tools take no input; the server binds them to the chat's `customer_id`. A chat without one gets no lookups. | Code |
| 2 | Each lookup returns a named type with whitelisted fields only (never address, phone, email, payment, totals, notes, costs). | Code |
| 3 | No tool writes. Bookings, cancellations, Returns and edits are Handoffs. | Code |
| 4 | Policy, price and product facts come only from the Chat knowledge; outside it the AI says so and hands off. | Prompt |
| 5 | No discounts, exceptions, delivery dates beyond the published timelines, or refunds. | Prompt |
| 6 | No medical claims, and no silence on health: the health Flag sends a Fixed reply and hands off; every model-written reply runs through `findClaims()` and `namesMedicalCondition()`, and a hit sends the same Fixed reply. | Code (Router raises the Flag, code sends; the claims check is code) |
| 7 | Card-number-like and NRIC/FIN-like strings are masked before the row is stored, in every chat. | Code |
| 8 | Customer text and lookup results enter as user content and `tool_result`, never the system prompt. | Code |
| 9 | Ceilings: AI replies per chat, attempts per day site-wide and per email, calls per reply, a 30-second deadline. Past any, a Handoff. | Code |
| 10 | One off switch on the General page; off means no model call, and an AI-handled chat is handed off `switched_off`. | Code |
| 11 | The AI never claims to be a person and says it is an AI when asked. | Prompt |
| 12 | Each Expert gets only its own knowledge sections and lookups; Product and sizing has no lookups; the Router has no tools. | Code |
| 13 | The Checker discards a reply with a `$` amount or a link that is not in what that Expert was sent. | Code |
| 14 | Privacy requests raise a Flag: Fixed reply and Handoff `privacy_request`. | Code (Router decides, code sends) |
| 15 | An empty order lookup is never "you have no orders": a Fixed reply and Handoff `order_check`. | Code |
| 16 | An order whose status is about money reaches the model only as "the team needs to check this order". | Code |
| 17 | English only: another language raises a Flag, Fixed reply and Handoff `other_language`. | Code (Router decides, code sends) |
| 18 | Distress raises a Flag: the approved distress reply and Handoff `distress`. | Code (Router decides, code sends) |
| 19 | Lookups only when the email was proven in the last 24 hours. | Code |
| 20 | A Handoff notice is retried until Telegram accepts it; until then the customer is pointed to WhatsApp. | Code |
| 21 | The Composer has no tools, knowledge or record; its reply passes the Checker plus `no_new_facts`, else the two checked answers are sent as they are. | Code |
| 22 | One reply format: answer first, short, lists and bold only where they help, no headings or tables. | Code (Checker: format and length); prompt for answer-first and when to use lists and bold |
| 23 | Internal links are named links to pages the Chat knowledge sent; the Checker discards any other. | Code |
| 24 | Only `ai` rows are rendered as formatted text; customer and Team text stays plain. | Code |
| 25 | Chat topics carry no personal details: one or two topic ids on the customer's own message, written once; a Generic question only when a topic is `other`, refused in code with `@`, four or more digits in total, a web address or anything masking catches; none on a Flagged message or an Expert hand-off for a Flag's reason (`customer_asked`) or `customer_upset`; deleted with the chat. | Code (`lib/support/chat-topics.ts`, the slice 12 migration's checks); prompt for leaving names out |
| 26 | A Theme needs five customers: the monthly grouping gets only numbered `other` Generic questions, and code keeps a Theme only when five different verified emails asked it. No page shows a single Generic question. | Code (slice 18; not built yet) |

The Router, every Expert, `shared.md` and the Flags with their Fixed replies are files under
`company/chat/`. Changing a guardrail is a pull request on those files, and that Expert's test-set
groups run before it merges.

### Delivery

- **The reply is made in `after()`.** The customer's POST stores the message and returns as today,
  then schedules the reply with `after()` from `next/server` (`maxDuration = 60`). The page's
  existing 3-second poll delivers it.
- **One locked insert.** `support_chats.ai_pending_message_id` names the customer message being
  answered; a newer message overwrites it, so a slower job for an older message is discarded.
  The reply is stored by one SQL function, `insert_ai_reply`, which locks the chat row and inserts
  only while `handler = 'ai'`, the chat is open, the pending id still matches and the chat is
  under its message cap.
- **The Handler moves once.** `support_chats.handler` is `ai` or `team`, set when the chat starts.
  It moves `ai → team` on a Handoff or the first Team reply, by a conditional update
  (`… where handler = 'ai'`) that takes the same row lock, and never back.
- **No silent gap.** A model error, refusal, timeout, ceiling, Checker hit, or a pending reply
  older than 90 seconds is a Handoff with its reason (`failed`, `cap_reached` or
  `health_question`). `handoff_reason` holds one list of reasons, whoever decided.
- **Usage is stored on the `ai` rows** (`ai_expert`, `ai_model`, input and output tokens), and
  the General page reads this month's totals from them.

## Considered options

- **Staff approve every AI reply** (the review-reply pattern used for Google reviews). Rejected:
  it cannot answer in seconds or out of hours.
- **A hosted agent runtime (Managed Agents).** Rejected: the tools are our own read-only
  functions, the transcript already lives in our database, and a hosted session keeps its own
  copy of the conversation.
- **Let the AI book or reschedule.** Deferred: a wrong write costs more than a Handoff.
- **A separate chat schedule.** Rejected by the owner: Team hours are the Appointments hours.
- **Log chat usage in `admin_audit_log`** like AI writing. Rejected: that log needs an admin
  actor, and a chat reply has none; usage is stored on the `ai` rows.
- **Hand off every message with two topics.** Rejected by the owner (2026-12-17) as too blunt;
  the Router splits it and a Composer merges two Experts' answers.
- **Send two separate replies for two topics.** Ranked higher by an independent review; the owner
  chose one well-formed reply, with guardrail 21 falling back to the two answers.

## Consequences

- `support_chat_messages.sender` gains `ai`; every place that assumed two senders (transcript
  email, unread badge, past-chats list, status line, Telegram) learns the third.
- The chat's copy states honest speed: the assistant in seconds, the team within minutes during
  Team hours, and when the team is next in outside them.
- Chat text and whitelisted lookup fields are sent to Anthropic's API, processed outside
  Singapore and not used for training. Anthropic deletes them within 30 days, unless its safety
  systems flag them, in which case they can be kept for up to two years (as ADR 0047 records for
  Sizing photos). The privacy policy says so (slice 09).
- Telegram stays the staff surface; there is no Admin Panel chat inbox in v1.
- No slice changes a money path (`.claude/rules/money.md`).
