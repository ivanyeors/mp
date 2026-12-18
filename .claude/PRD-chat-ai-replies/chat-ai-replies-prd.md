# PRD: AI replies in the website chat, with a clear handoff to the team

Status: Draft, reviewed against the code on 2026-12-16 (owner decisions taken 2026-12-15); second
review's edge cases and the router-and-experts design folded in on 2026-12-17; the Router that
understands intent, two-Expert answers and the reply format added the same day (owner). Topic
tagging added on 2026-12-18 (owner; slices 17 to 20). Nothing built.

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
5. **A router and narrow experts, not one large prompt.** Each customer message passes a gate
   (fixed rules), a **Router** (a model that reads the whole chat, works out what the customer is
   asking, and sends each part to the right **Expert** or raises a **Flag**), one or two Experts
   (each a prompt that sees only its own part of the Chat knowledge and its own lookups), a
   **Composer** when two Experts answered (it merges both into one short reply and adds no fact)
   and a **Checker** (fixed rules) before it is sent. A Flag (health, privacy request, distress,
   another language, wants a person) sends a **Fixed reply** the owner approved and hands off; no
   model writes that answer. Every reply follows one format: the answer first, short, with lists,
   bold and named links to our own pages where they help. The chart is `chat-ai-pipeline.svg`.
6. **The guardrails are readable where the agents are.** Each Expert, the Router and the Fixed
   replies are one file each under `company/chat/`. The chat reads those files when it runs, and
   the Admin Panel's Agents page shows them with each Expert's numbers.
7. **Privacy by construction.** The model never chooses whose data to read, sees only whitelisted
   fields, cannot change anything, and chats are deleted 12 months after their last message.
8. **What customers ask about.** The Router's one call also tags each customer message with its
   **Chat topics**, and a message about no listed topic also with a **Generic question** (the
   question restated without personal details).
   The owner sees monthly counts per topic and per Flag, and once a month the questions that fit
   no topic are grouped into **Themes**, each shown only when at least five customers asked it
   ("Topic tagging" below).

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

## Owner decisions (2026-12-17)

Answers to "Questions for the owner" below.

1. **Yes.** A code-verified email that matches a `customers` row links the chat to that Customer
   (slice 08), with the 24-hour proof rule (guardrail 19).
2. **Yes.** A Telegram reply to a Website chat needs "Answer customer messages"
   (`telegram.social-inbox-reply`); slice 07 builds the check.
3. **Yes, read as: accept and state it.** Copies in the Telegram group and the support inbox
   outlive the 12-month deletion, and the privacy policy says so (slice 09). The question offered
   two options and the answer was "yes for all"; confirm if a separate rule was meant.
4. **Yes.** An Appointments blocked range counts as the team being closed (slice 02).
5. **Yes.** Recorded as the owner's go-ahead on the overseas transfer to Anthropic. Slice 09 still
   records in the ADR which document it rests on (Anthropic's Data Processing Addendum) and the
   date.
6. **Approved by the owner on 2026-12-17**, all six Fixed replies and both Fixed lines, as written
   under "Fixed replies (approved)". The two numbers in the distress reply were checked the same
   day: 995 (SCDF emergency medical services, scdf.gov.sg) and 1767 (Samaritans of Singapore,
   24 hours, sos.org.sg and moh.gov.sg).
7. **Yes.** The owner writes the FAQ entries; until each exists its topic is a Handoff (slice 05).

### Later the same day: intent, two Experts, format

The owner found a Handoff for a two-topic message too blunt for an AI, and asked for a model that
understands the question, routes it to the Experts, and a reply that is short and easy to read.

- **The Router understands intent.** It runs on Claude Opus 5.5, reads the whole chat, and returns
  what the customer wants in one sentence plus up to two parts, each for one Expert (slice 12).
- **Two topics are answered, not handed off.** Both Experts answer at once; a Composer merges the
  two checked answers into one reply; the Checker runs again on the result (slice 16). The
  `two_topics` Flag and its Fixed reply are removed.
- **An unclear message gets one question back**, not a Handoff (slice 12).
- **One reply format** for every Expert and the Composer (guardrail 22).
- **Every model step runs on Claude Opus 5.5** (owner, 2026-12-17): Router, Experts, Composer and
  the test set's grader. No second model is added to `AI_MODELS`.
- **Trade-off accepted.** An independent review (2026-12-17) ranked a Composer below sending two
  separate replies, because a model rewrites text the Checker has passed. The owner chose one
  well-formed reply. Guardrail 21 is the answer to that risk: the merged reply may contain no
  number, price, date or link that is not in the two checked answers, and when it does, or the
  Composer fails, the two checked answers are sent as they are, one under the other.

## Owner decisions (2026-12-18)

1. **Yes, add topic tagging** (owner, 2026-12-18), as slices 17 to 20, with its Router change folded
   into slice 12 before that slice is built. Why: to see which topics customers ask about most,
   from data with personal details removed, and decide which FAQ entries to write and what to fix.
2. **Team-handled chats are not tagged in v1.** _Recommendation, awaiting the owner's
   confirmation_ (Question 9; slice 20). Tags ride on the Router call, which a team-handled chat,
   or an AI chat after its Handoff, does not get. Tagging them needs a model call of its own and
   sends text to Anthropic that is not sent today.
3. **The privacy policy clause and the info card line** for topic tagging are proposals in slice 19.
   _Awaiting the owner's approval_ (Question 8).

### Privacy wording for topic tagging (slice 19)

Status: proposed 2026-12-18, awaiting the owner's approval. The owner approves each line or rewrites
it here; the shipped text must equal these lines (`app/[lang]/privacy-policy/privacy-policy.test.tsx`
and `components/support/assistant-info.test.tsx` read them). When approved, replace "proposed
2026-12-18, awaiting the owner's approval" with "approved by the owner on <date>".

Changed from the slice's first draft to match the code: it says the assistant *notes* topics (no
monthly totals exist until slice 17, so none are named); it names only questions the AI assistant
reads (team-handled chats get no Router call); it says the summary is written without personal
details because the Router is told to, and names what code refuses (`@`, four or more digits, a web
link); it says Flagged messages get no topics.

Round 2 (review, 2026-12-18): code now keeps the two promises the first draft made without code
behind them. `cleanGenericQuestion` refuses four or more digits anywhere in the sentence (any
script) and a bare `word.tld` web address, so the line says "four or more digits or a web address";
and an Expert hand-off for a reason a Flag also uses (`customer_asked`, plus `customer_upset`)
stores no topics, as a Flag does.

- **Section 4 item:** "Learn which topics customers ask about in our website chat, so we can write clearer answers and improve our products and service. When our AI assistant reads a question in the chat, it notes one or two topics for it from a fixed list and, if the question or part of it fits none of those topics, a one-sentence summary of it. The assistant is told to write the summary without names, contact details, order numbers or other personal details, and we do not keep a summary that contains an @ sign, four or more digits or a web address. We do not note topics for a message the assistant passes to our team as a health question, a privacy request, a sign of distress, a message in another language or a request for a person. We keep the topics and the summary with your message and delete them with the chat, 12 months after its last message."
- **Section 6 item:** "An AI service provider (Anthropic) that writes the first replies in our website chat and sorts chat questions by topic, as described in Section 4"
- **Info card line:** "It also notes the topics of your questions, leaving out personal details, so we can see what people ask about and improve our answers."

## Fixed replies (approved 2026-12-17)

Sent word for word with the "AI assistant" label. None may trip `findClaims()` (so none says
"pain", "treatment" or "relief"). Slice 12 moves them to `company/chat/flags.md`.

| Flag | Draft |
|---|---|
| Health | "I'm an AI assistant, so I can't advise on anything to do with your health. I've asked our team to join. They can help you with size and fit, and for a medical concern your doctor is the right person to ask." |
| Privacy request | "I'm an AI assistant and I can't act on requests about your personal data. I've passed this to our team, who will reply to you by email." |
| Distress | "I'm an AI assistant and I can't help with this, but please don't wait. If you are in danger or need urgent medical help, call 995. If you are struggling and want to talk to someone, the Samaritans of Singapore are on 1767 at any hour. I've also let our team know." |
| Another language | "Sorry, I can only reply in English. I've asked our team to join and help you." |
| Wants a person | "Of course. I've asked the team to join." |
| An order the chat cannot see | "I can't see an order under this email here. It may be under a different email, or from before our new website. I've asked the team to check." |

Two **Fixed lines** that are not Handoffs (same file, same approval):

| Line | Draft |
|---|---|
| Unclear message (`clarify`) | "I want to make sure I answer the right thing. Could you tell me a little more about what you need?" |
| More than two questions (`more_questions`) | "That's your first two questions. Send the next one and I'll take it from there." |

Each Fixed reply is followed by the Team-hours line the page already adds ("They usually reply within a few
minutes." or "They're back tomorrow at 10am and will reply here, and by email if you've left.").
The distress numbers (995, and 1767 for the Samaritans of Singapore) must be checked against the
official pages before approval.

## Who can ask what

Everyone in the chat has a verified email. A **Customer** here means the chat has a
`customer_id`. Today that is set only when the chat was started signed in, or when a signed-in
customer later opens the chat list (`listCustomerChats`, `lib/support/chat.ts:360`, adopts chats
with the same email). Slice 08 also sets it at start when the verified email matches a `customers`
row (Question 1).

| | Verified email, no `customer_id` | Customer |
|---|---|---|
| AI answers | Sizing and fit, product differences (Mpillow Basic, Mpillow Premium, Mbolster), how a fitting works, locations and their addresses, Team hours, shipping timelines, the no-refund policy and its alternatives, the 10-year fillings warranty, published prices and service fees | The same, plus their own order status and tracking, upcoming appointments, Return status, points balance |
| AI hands off | Booking or changing a fitting (after giving the self-service link), anything the Chat knowledge does not cover, a health question, a privacy request, a message not in English, a message still unclear after one question back | The same, plus pillow adjustments, order or address changes, a Return or exchange request, complaints, anything about a charge, an order it cannot see, an order whose status is about money |
| AI never does | Read any person's data | Show another person's data; reveal address, phone, payment details, `internal_notes`, CRM notes, costs |

Refunds: Mpillow gives no refunds on any product (**No-refund policy**, CONTEXT.md, owner
2026-12-14). The AI states that policy and its alternatives from the Chat knowledge; it never says
a refund is possible, and a customer who still wants one is handed off. A cancelled visit's fee
refund is a service-fee matter and is also handed off.

### Common questions and where each is answered

The second review listed the questions a business like this gets most. Each has one home:

| Question | Home |
|---|---|
| Which size, which product, how a fitting works | Product and sizing Expert, from the FAQ |
| "I have neck pain, which size?" | Health Flag: Fixed reply, then the team |
| Exact price of a custom build | The three "from" prices and a link to the configurator; never a computed price |
| Delivery fees, self-collection, overseas shipping | FAQ entry the owner writes (slice 05); until it exists, Handoff |
| Payment methods and instalments | FAQ entry the owner writes; until it exists, Handoff |
| Promo codes; how points are earned and spent | FAQ entry the owner writes; a code or discount request is always a Handoff |
| Walk-ins without a booking; a fitting for a child or as a gift | FAQ entry the owner writes; until it exists, Handoff |
| Where is my order, when is my fitting | Orders / Fittings Expert, from the Customer's own record |
| Reschedule or cancel a fitting, start a Return, see an order | The self-service link from the Chat knowledge, and the team on request |
| "Delete my data", "what do you hold on me", "unsubscribe me" | Privacy Flag: Fixed reply, then the team |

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
11. As the Owner, I can read each Expert's guardrails and Fixed replies on the Agents page, in
    plain words, with how often each Expert answered, handed off and was marked wrong.
12. As a visitor, I can mark an AI reply as unhelpful, and the team sees it.
13. As a visitor whose question touches health, I get a clear, kind reply and a person, not
    silence.
14. As a visitor who asks two things in one message, I get one short reply that answers both.
15. As the Owner, I can see each month which topics customers ask about most and how often each
    Flag was raised, with no personal details, so I can decide which FAQ entries to write and what
    to fix.
16. As the Owner, I can see the questions that fit no topic grouped into themes, each asked by at
    least five customers, and copy them to plan FAQ entries.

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
6. **No medical claims, and no silence on health.** Comfort, fit and sizing only. A customer
   message about pain, a condition, surgery or a symptom raises the health Flag: the customer gets
   the health Fixed reply and the team (reason `health_question`). The Fixed reply is checked with
   `findClaims()` once, in a test, not at runtime. Every model-written reply is still run through
   `findClaims()` (`lib/claims.ts:51`) and `namesMedicalCondition()` (`lib/claims.ts:55`) before it
   is stored; a hit discards the reply, sends the same Fixed reply and hands off
   `health_question` (never `failed`).
7. **Sensitive strings masked before storing and before the model.** Card-number-like strings
   (13 to 19 digits, spaces or dashes allowed, passing the Luhn check) and NRIC/FIN-like strings
   (`[STFGM]\d{7}[A-Z]`, any case) in a customer message are replaced with `[card number removed]`
   / `[NRIC removed]` before the row is inserted, in every chat, AI or not.
8. **Customer text and lookup results are data.** They enter as user content and `tool_result`
   blocks, never in the system prompt.
9. **Ceilings.** At most N AI replies per chat, M reply attempts per day across the site and K
   per verified email per day (all settings; an attempt counts whether or not it produced a
   reply); per reply at most one Router call, two Experts with 3 calls each (tool rounds) and
   one Composer call; a 30-second deadline per reply. A two-part reply is one reply and one
   attempt. Past any of them, the chat hands off. The existing per-IP rate limits
   stay.
10. **Off switch.** One setting on the General page. Off means no model call anywhere in the chat
    path; an AI-handled chat that receives a message while off is handed off with reason
    `switched_off`.
11. **The AI never claims to be a person** and says it is an AI when asked (prompt + test set).
12. **Least access per Expert.** An Expert's request carries only the knowledge sections and the
    lookups its file names. The Product and sizing Expert has no lookup tool at all, so a trick
    message in a product question cannot reach a person's record. The Router has no tools and is
    sent no lookup result.
13. **Runtime grounding (Checker).** A model-written reply is discarded when it contains a `$`
    amount that is in neither the Chat knowledge sent to that Expert nor a lookup result of this
    turn, or a link whose host is not mpillow.com and that is not a tracking link from a lookup
    result of this turn.
14. **Privacy requests are never handled by the AI.** "Delete my data", "what do you hold on me",
    "unsubscribe me", "stop emailing me": the privacy Flag sends a Fixed reply and a marked notice
    to the team (reason `privacy_request`). The AI does not confirm, explain or refuse.
15. **Orders the AI cannot see.** `my_orders` can miss an order (placed before this platform, as a
    guest under another email, or in store). The AI never says a customer has no orders: an empty
    result is a Fixed reply and a Handoff (`order_check`), decided in code.
16. **Money statuses.** An order whose status is about money (refunded, partly refunded, disputed,
    payment failed, awaiting payment) reaches the model only as "the team needs to check this
    order", and the reply hands off `order_check`.
17. **English only, said once.** A message not in English raises the language Flag: a Fixed reply
    in English and a Handoff (`other_language`). The AI never translates policy.
18. **Distress.** A message about self-harm, an emergency or acute symptoms gets the distress
    Fixed reply (wording the owner approved, 2026-12-17) and a Handoff (`distress`).
19. **Recent proof of the email before personal data.** Lookups are offered only when the chat's
    email was proven (sign-in session or emailed code) within the last 24 hours. A chat resumed
    from an older chat's saved token gets no lookups; the AI gives the sign-in link and offers the
    team.
20. **A Handoff the team never saw is not a Handoff.** The Telegram notice is retried until it
    is posted; while it is not, the customer is told to use WhatsApp, not that the team has it.
21. **The Composer adds nothing.** It has no tools, no Chat knowledge and no customer record: it
    is sent the customer's message, the Router's one-sentence intent and the two answers the
    Checker has passed. Its reply goes through the Checker again, plus the rule `no_new_facts`:
    every number, `$` amount, date, link, email address and phone number in it appears in one of
    the two answers. A failure sends the two checked answers as they are.
22. **One reply format, used only when it helps.** Every Expert and the Composer follow
    `company/chat/shared.md`: the answer in the first sentence; about 80 words per topic at most;
    no greeting after the first reply and no closing pleasantry; at most one question back. A
    one-line answer stays one plain line. Formatting is for replies that need it: a blank line
    between two topics; steps as a numbered list; three or more options as a "- " list; bold for
    the one fact the customer came for (a date, a price, a status), at most once per topic.
    Nothing else: no headings, tables, code or images.
23. **Links to our own pages are named links.** When a reply sends the customer to a page on this
    site, it is written `[Book a fitting](/book)`: the words say where it goes, the target is a
    path, and the chat shows it as a link the customer can tap, never a bare URL. The Checker
    discards a reply whose internal link is not one of the links the Chat knowledge sent to that
    Expert, so the AI cannot invent a page. A tracking link from a lookup is the only outside
    link; it is shown as "Track your parcel" and opens in a new tab.
24. **Only AI replies are rendered.** The chat bubble renders bold, lists and links for `ai` rows
    alone. Customer and Team text stays plain, as today, so nobody can type a disguised link
    into a chat.
25. **Chat topics carry no personal details.** The Router is told to restate the question without
    names, contact details, order or booking numbers, addresses or booking dates (prompt), and
    code refuses a Generic question with `@`, four or more digits in total, a web address (with or
    without `http`/`www.`) or anything the chat's masking catches, storing the topics only. A Generic question is stored only when the
    topics include `other`; for any other topic only the topic ids are kept (code and a database
    check), since nothing uses that text in v1. A message that raised a Flag stores no topics
    and no Generic question: it is counted by its Flag only; nor does an Expert hand-off for a
    reason a Flag also uses (`customer_asked`, and `customer_upset`, slice 19). Tags are stored on the customer's own
    message, written once, server-only, and deleted with the chat.
26. **A Theme needs five customers.** The monthly grouping is sent only the numbered Generic
    questions tagged `other` (no chat id, no email); code keeps a Theme only when at least five
    different verified emails asked it, and checks its name and description as in guardrail 25.
    No page or export shows a single Generic question.

## Implementation decisions

- **Pipeline, in code order.** (1) Gate: off switch, ceilings, `handler`, masking. (2) Router:
  one call to Claude Opus 5.5 with structured output
  `{ intent, parts[], more, unclear, flags[] }`, given the chat so far (the last 20 messages) and
  no customer record. `parts` is up to two `{ expert, question }`. (3) A Flag sends its Fixed
  reply and hands off, with no further model call. `unclear` sends the `clarify` line once per
  chat. Otherwise each part's Expert answers on Claude Opus 5.5, two at the same time when there
  are two. (4) Checker on each answer: format, length, claims, grounding, links (guardrails 13, 22, 23). (5) With
  two answers, the Composer writes one reply and the Checker runs on it (guardrail 21). (6) The
  locked insert. This is Anthropic's "routing" workflow, with "sectioning" for two parts and a
  separate guardrail step (`research.md`); the Experts never call each other and no model holds
  every lookup.
- **Experts are files.** `company/chat/router.md`, `company/chat/flags.md` (each Flag: meaning,
  Fixed reply, Handoff reason), `company/chat/shared.md` (rules every Expert follows) and
  `company/chat/experts/<id>.md` (frontmatter: name, what it answers, what it hands off, knowledge
  sections, lookups; body: its instructions). The request for an Expert is built from
  `shared.md` + its file + its knowledge sections, as one cached block. Changing a guardrail is a
  pull request on these files, and that Expert's test-set groups run before it merges.
- **Today's date is in the request.** The current Singapore date and time and the Team hours
  state go in a `role: "system"` message appended after the last customer message (Opus 5.5 accepts it), so the cached prefix does not change every minute.
- **Messages API with our own short loop** on `claudeClient()`, Experts on `DEFAULT_AI_MODEL_ID`
  (`lib/ai/models.ts:116`, Claude Opus 5.5). Follow the call shape of
  `lib/crm/suggest-message.ts:111`: `client.beta.messages.create` with
  `betas: [SERVER_SIDE_FALLBACK_BETA]`, `fallbacks: "default"`, `output_config: { effort: "low" }`.
  Opus 5.5 rejects forced `tool_choice` (`any`/`tool`): use `auto` with `strict: true` tools and
  steer from the prompt. Per-request options `{ timeout: 20_000, maxRetries: 1 }` override the
  client's 45-second, 2-retry defaults (`lib/ai/claude.ts:74`), which could otherwise take over two
  minutes. `stop_reason` must be `end_turn`, or `tool_use` whose calls are all tools this request offered;
  `refusal` or `max_tokens` is a failure. A Router refusal or an answer outside its schema is also
  a failure. The system prompt plus the Chat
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
  count toward that cap; the per-chat AI cap (default 20) keeps a chat well under it, and the job
  hands off `cap_reached` before calling a model when the chat is within two messages of full, so
  a full chat is never a silent gap.
- **Sender.** `support_chat_messages.sender` gains `ai`. Team replies stay `staff`. Handoff notices
  are not messages: they are chat state (`handler`, `handoff_reason`, `handed_off_at`) that the
  page renders as a note. A Fixed reply is stored as an `ai` row with `ai_model` null and
  `ai_expert` naming the Flag, so the customer, the transcript and Telegram all show it.
- **One list of Handoff reasons.** `handoff_reason` stores the specific reason, whoever decided:
  `customer_asked`, `staff_replied`, `switched_off`, `cap_reached`, `failed`, `outside_knowledge`,
  `needs_action`, `customer_upset`, `order_check`, `health_question`, `privacy_request`,
  `distress`, `other_language`, `other`. The AI's `hand_off` tool takes the six a model may
  choose (`outside_knowledge`, `needs_action`, `customer_asked`, `customer_upset`, `order_check`,
  `other`); the rest are set by code.
- **Handler.** `support_chats.handler` is `ai` or `team`, decided when the chat starts (switch on,
  Claude configured, the chat in the rollout: its email is a test email or its id falls in the
  rollout share, and no chat from the same email was handled by the team in the last 7 days, so
  the AI does not restart without what the team said). It moves `ai → team` once, on a Handoff or the first Team reply, and never back.
  Every move is a conditional update (`… where handler = 'ai'`), so it takes the same row lock as
  `insert_ai_reply`. Check the flow with the `statechart` skill before building slice 07.
- **Failure.** A model error, refusal, timeout, deadline, cap, Checker hit or a pending reply
  older than 90 seconds (the function was killed) is a Handoff with reason `failed`,
  `cap_reached` or `health_question`, never a silent gap. The stale check runs on the customer's
  poll, on the leave beacon and in the daily job, so it does not depend on the page staying open.
- **Handoff delivery.** `handoff_posted_at` is set only when Telegram accepted the notice. The job
  tries twice; the poll, the leave beacon and the daily job retry an unposted notice. After 60
  seconds unposted, the customer's note reads "We couldn't reach the team just now. Please message
  us on WhatsApp" with the link.
- **A Handoff nobody answers.** While the customer's page is open inside Team hours, a Handoff
  with no Team reply after 10 minutes re-posts once in Telegram. The daily job (02:00 UTC, 10am
  in Singapore) posts one list of Handoffs still without a Team reply. A customer message in a
  `team` chat more than 6 hours after the previous message posts a "customer is back" notice.
- **Pre-chat copy never over-promises.** Before a chat exists the page cannot know its Handler, so
  the launcher uses the neutral Team-hours copy of slice 02 unless AI replies are on for every new
  chat (`enabled` and share 100). AI copy appears once the chat's own `handler` is `ai`.
- **Quality loop.** A customer can mark an AI reply unhelpful; Staff can mark one wrong from
  Telegram; both are stored on the `ai` row and counted per Expert. The owner reads a weekly
  sample (slice 15).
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
- **Usage.** Each `ai` row stores `ai_expert`, `ai_model`, `ai_input_tokens` (uncached + cache read + cache
  write, summed over the reply's calls) and `ai_output_tokens`. The General panel shows this
  month's AI replies, Handoffs by reason and an estimated cost with `tokenCostUsd`
  (`lib/ai/models.ts:126`). AI chat usage is not written to `admin_audit_log`: that log needs an
  admin actor (`recordAdminAction`), and a chat reply has none.
- **Retention.** The daily job (`app/api/cron/results-sla/route.ts`, the only daily cron besides
  appointment reminders in `vercel.json`; ADR 0030 says to add runners there, not a third cron)
  deletes chats whose `last_message_at` is over 12 months old; messages cascade
  (`on delete cascade`).
- **Anthropic.** Chat text and whitelisted lookup results are sent to Anthropic's API, processed
  outside Singapore (no Singapore `inference_geo`), not used for training, and deleted by
  Anthropic within 30 days unless its safety systems flag them, in which case they can be kept for
  up to two years (ADR 0047).
- **No money path.** No slice changes a file listed in `.claude/rules/money.md`. The Returns
  reader lives in `lib/support/`, not `lib/rma/` (which is a money path); prices are read through
  existing readers without editing `lib/pricing/`. If a slice finds it must edit one, it says so in
  the pull request and gets the `reviewer` check.

## Topic tagging (owner, 2026-12-18)

The owner wants to know what customers ask about most, from data with personal details removed.
Two gaps in the design before this: `support_chats.ai_intent` (slice 12) is replaced on every
message, so it cannot be counted; and team-handled chats get no Router call at all.

- **On the Router call that already happens** (slice 12). Its structured output gains `topics` (at
  most two ids from `CHAT_TOPICS` in `lib/support/chat-topics.ts`, 18 values ending in `other`;
  adding a topic is one change there) and `generic_question` (one short sentence with no personal
  details). They describe the customer message the reply answers. The sentence is kept only when
  the topics include `other`: slice 18 groups only those, and for a fixed topic the id says enough,
  so keeping the text would hold data with no purpose (owner, 2026-12-18).
- **Stored on the customer's message row**, `support_chat_messages.topics` and
  `generic_question`, written once (`… where topics is null`), never on the chat row, so nothing is
  overwritten. Server-only like the rest of the chat tables. A Flag stores neither (guardrail 25).
  A tagging problem never changes the reply or causes a Handoff.
- **Two layers of redaction**: the Router's instructions, then `cleanGenericQuestion` in code
  (guardrail 25), with a database check on digits and `@` as a backstop.
- **Monthly figures** (slice 17): per topic and per Flag, plus how many customer messages were
  tagged, in `support_chat_topic_months`, written by the daily job. They hold counts only and are
  kept after the chats are deleted. Shown on the Agents page's Router card and Router detail page
  (slice 14), and as one line in the first Monday message of each month (slice 15).
- **Themes** (slice 18): once a month the `other` Generic questions are grouped by one Opus 5.5
  call; a Theme is kept only when at least five customers asked it (guardrail 26).
- **Team-handled chats are not tagged in v1** (owner decision 2 above, awaiting confirmation;
  slice 20 says what tagging them would take). The figures are a sample of AI-handled chats until
  their Handoff, and the page says so.
- **Retention.** Tags go with the chat at 12 months: `support_chat_messages.chat_id` is
  `on delete cascade` (`20261024120000_support_chats.sql:90`), so slice 10 needs no change. The
  monthly counts and Themes have no link to a chat and are kept.
- **Privacy policy.** One clause in section 4 and one line on the info card (slice 19), proposed
  wording awaiting the owner's approval; the public rollout step waits on it.
- **Cost and ceilings.** No extra model call for an AI-handled chat: about 300 more cached input
  tokens and 40 more output tokens per Router call, under a tenth of a US cent. The per-reply
  ceilings of guardrail 9 are unchanged. The grouping adds one call a month (at most 2,000
  questions, retried on at most 7 days), outside the reply ceilings and off when the switch is
  off.

## Out of scope (v1)

- AI replies on WhatsApp, Facebook, Instagram or TikTok messages.
- Any write action by the AI (booking, rescheduling, Returns).
- Images or attachments in the chat.
- An Admin Panel inbox for website chats; Telegram stays the staff surface.
- Languages other than English (the chat components are English-only today; guardrail 17).
- Experts that call each other, an orchestrator model that holds every lookup, and more than two
  Experts on one message (the third question is answered on the next message).
- Editing guardrails in the Admin Panel. They are files, so every change is reviewed, tested and
  has a history.
- The `/guides/*` articles as Chat knowledge (long SEO text; one topic is neck pain, too close to
  the claims line). Revisit after the test set.

## Later (found in the second review, not in v1)

Debouncing several quick messages into one reply; a circuit breaker that turns AI replies off
after repeated Claude errors; a block list for abusive addresses; a contact address for press,
jobs and wholesale enquiries; staff first names reaching Anthropic through the transcript; another
person's details pasted by a customer; "I can't view images, please use WhatsApp" when a customer
mentions a photo; Staff editing a Telegram reply after sending; chats from minors; split
shipments; a household sharing one email; gift recipients asking about the giver's order.

## Questions for the owner

Questions 1 to 7 are answered under "Owner decisions (2026-12-17)". Questions 8 and 9 (topic
tagging, 2026-12-18) are open. The questions are kept as asked.

1. **Is a code-verified email that matches a `customers` row enough to show that customer's
   orders?** The chat's code (`lib/support/chat-codes.ts`) proves the address the same way the
   email sign-in does, and `listCustomerChats` already joins chats to an account by email. If yes,
   slice 08 sets `customer_id` at start; if no, lookups are for signed-in chats only. Proposed:
   yes, together with guardrail 19 (proof within the last 24 hours).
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
   (your decision as worded) or also treat a blocked range as closed. The first review proposed
   weekly availability only. The second recommends treating a blocked range as closed: otherwise
   the chat promises "a few minutes" on a public holiday.
5. **PDPA overseas transfer.** Whether Anthropic's Data Processing Addendum meets PDPA's transfer
   obligation for chat text and the whitelisted fields is a legal judgement. It must be recorded
   before slice 11's public step.

6. **Fixed reply wording.** The Fixed replies speak for Mpillow with no model in between: health,
   privacy request, distress, another language, an order the AI cannot see, wants a person, two
   topics. Slice 12 drafts them; the owner approves each before slice 11's first step. The
   distress line in particular (what to say, which numbers to give) is the owner's call.
7. **FAQ entries for the common questions** with no published answer (the table under "Who can ask
   what"): delivery fees, self-collection and overseas shipping; payment methods and instalments;
   promo codes and points; walk-ins, children and gift fittings. The owner writes them in the FAQ
   editor; until then each is a Handoff.
8. **The privacy wording for topic tagging.** Slice 19 proposes one item for section 4 of the
   privacy policy, a change to the Anthropic line in section 6, and one line on the info card.
   Approve or rewrite them; the public rollout step waits on it.
9. **Tag team-handled chats?** Recommended: no, not in v1 (slice 20, option 1). Only messages the
   Router already reads are tagged, so team-handled chats and messages after a Handoff are not
   counted. Including them needs a tagging-only model call per message (about half a US cent each)
   and sends team-handled chats' text to Anthropic for the first time.

## Second review (2026-12-17)

A second agent reviewed the PRD and issues for missed cases. Folded in:

- **Must fix:** health questions got no answer (guardrail 6, slice 12); "no orders" for orders the
  chat cannot see (15, slice 08); money statuses read out (16, slice 08); no current date in the
  request (slice 06); a Handoff notice that failed was never retried (20, slice 07); privacy
  requests (14, slices 09 and 12); launcher copy promising AI at partial rollout (slice 06).
- **Should add:** other languages (17); unanswered Handoffs (slice 07); runtime grounding (13);
  per-email cap (slice 04); a new chat after a team-handled one (slice 04); a customer returning
  to a handed-off chat (slice 07); the quality loop (slice 15); the summary marked unverified
  (slice 07); self-service links (slice 05); the transcript email naming the Handoff (slice 07);
  accessibility (slices 03 and 06); distress (18); shared devices (19).
- **Contradictions settled:** pre-chat copy and the rollout share; `stop_reason` with tool calls
  and the checks on text beside `hand_off`; one list of Handoff reasons; a full chat hands off;
  the daily cap counts attempts; no `staff` rows in an AI request.

Several incident sources the review cited (Cursor, DPD, Chevrolet, Klarna, OWASP) came from search
summaries only and are not relied on here.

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
