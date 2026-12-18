# 12 — The Router, Flags and Fixed replies

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 07
**User stories:** 1, 3, 13, 15
**Labels:** `enhancement`, `needs-triage`, `area:storefront`, `privacy`

## Goal

Before any model writes an answer, a model reads the chat, works out what the customer is asking,
and either sends each part to the Expert who should answer or raises a Flag. A Flag sends wording the owner approved and brings in the team, so
a health question, a privacy request, a distress message or a message in another language never
gets a model-written answer and never gets silence.

The same call also tags the customer's message with its **Chat topics** and a **Generic
question** (topic tagging, owner 2026-12-18; PRD, "Topic tagging"), stored on that message's own
row, so slices 17 and 18 can count what customers ask about. No extra model call.

## Scope

**Files** (new folder `company/chat/`; the chat reads them at run time and slice 14 shows them):

- `company/chat/router.md`: frontmatter `model: claude-opus-5-5`; body is the Router's
  instructions: the Experts by id with one line each, the Flags with examples, "say what the
  customer wants in one sentence; give each part to one Expert, two parts at most; a Flag anywhere
  in the message wins over every part; write nothing for the customer".
- `company/chat/flags.md`: frontmatter list, one entry per Flag:

| `id` | Raised when | `reason` | Notice head |
|---|---|---|---|
| `health` | pain, a condition, surgery, a symptom, "will it help my …" | `health_question` | 🙋 |
| `privacy` | delete, access, correct or export my data; unsubscribe; stop contacting me | `privacy_request` | 🔒 |
| `distress` | self-harm, an emergency, acute symptoms | `distress` | 🚨 |
| `language` | the message is not in English | `other_language` | 🙋 |
| `wants_person` | asks for a person, a manager, a call | `customer_asked` | 🙋 |

  Each entry also has `reply` (the Fixed reply) and `meaning` (plain words for the Agents page).
  The same file holds the two Fixed lines, `clarify` and `more_questions`, each with `reply`,
  `meaning` and `approved`; they send no Handoff.
  Copy the wording from the PRD ("Fixed replies (approved 2026-12-17)") exactly, with
  `approved: true`. A new or changed entry starts `approved: false`, and while any entry is
  unapproved the loader refuses to start AI replies outside the Test emails list.

**Loader** `lib/support/chat-experts.ts`: `readChatHarness()` parses the files with a zod schema
(the pattern of `lib/company/roster.ts`), returns `{ router, flags, problems[] }`, and is cached
per deployment. Any problem (a missing reply, an unknown reason, a duplicate id) makes
`chatHandlerAtStart` return `team`: a broken file turns the AI off, it never runs half-configured.
Confirm `company/chat/**` is traced into the chat routes' bundle (`outputFileTracingIncludes` in
`next.config`), as the Agents page already needs for `company/`.

**Model list.** The Router runs on Claude Opus 5.5, already in `AI_MODELS`, as every model step
does (owner, 2026-12-17). No model is added.

**The Router call** — `routeMessage(transcript, harness)` in `lib/support/chat-router.ts`:

- `client.messages.create`, model from `router.md`, `max_tokens: 500`,
  `output_config: { effort: "low", format: { type: "json_schema", schema } }` with
  `{ intent: string, parts: { expert: <enum of Expert ids>, question: string }[], more: boolean, unclear: boolean, flags: <enum of Flag ids>[], topics: <enum of CHAT_TOPICS ids>[], generic_question: string }`,
  `additionalProperties: false`. `intent` is one sentence for Staff and the Composer, never shown
  to the customer; `question` is that part in the customer's own terms; `more` is true when the
  message asks more than two things. `topics` (at most two) and `generic_question` describe only
  the customer message this reply answers (the newest, plus any earlier one since the last `ai`
  row), not the whole transcript the Router reads. `generic_question` is kept only when `topics`
  contains `other`; for any other topic code discards it and stores the topic ids alone. See "Chat
  topics" below. In code: `parts`
  longer than two, or two parts naming the same Expert, → `failed`. Fetch the structured-outputs page before writing the call and
  copy its shape (`typescript/claude-api/tool-use.md` in the `claude-api` skill).
- Input: the Router's instructions as the cached `system` block; the chat so far (the last 20
  messages, masked already) as the conversation, so "yes, the second one" and a question that
  builds on an earlier answer can be routed. No customer record, no lookup result, no tools.
- `betas` and `fallbacks` as the Expert call. `stop_reason: "refusal"`, a timeout
  (`{ timeout: 8_000, maxRetries: 1 }`) or output that fails the schema → hand off `failed`.
- Parse with zod in code as well; an unknown Expert id or Flag id → `failed`.

**Chat topics** — `lib/support/chat-topics.ts`, the one place the list lives. Adding, renaming or
retiring a topic is one change to `CHAT_TOPICS` (no migration: the column holds the id as text and
the database does not check the value). The schema's enum, the Router's instructions, the figures
(slice 17) and the Agents page all read it.

- `CHAT_TOPICS`: `{ id, label, asks }[]`, `asks` being the plain words the Router is given and the
  Agents page shows. `renderTopicsForRouter()` appends the list to `router.md`'s body in the cached
  `system` block, so the block changes only when the list does.

| `id` | The customer asks about |
|---|---|
| `sizing_and_fit` | which size, fit, pillow height, sleeping position |
| `product_choice` | Mpillow Basic, Mpillow Premium or Mbolster; materials; what is inside |
| `care` | washing, covers, how long a pillow lasts |
| `prices` | product prices, the price of a custom build |
| `service_fees` | fitting and re-adjustment fees |
| `fitting_process` | how a fitting works, how long it takes, what to bring |
| `booking` | booking, moving or cancelling a fitting; their own appointment |
| `locations_and_hours` | where we are, opening hours, walk-ins, parking |
| `order_status` | where an order is, tracking |
| `delivery` | delivery timelines and fees, self-collection, overseas shipping |
| `payment` | payment methods, instalments |
| `promotions` | promo codes, discounts, sales |
| `returns_and_exchanges` | the no-refund policy, exchanges, upgrades, a Return's progress |
| `warranty_and_adjustments` | the fillings warranty, re-adjustments, a worn pillow |
| `points_and_account` | points, signing in, account details |
| `gifts_and_family` | a gift, a fitting for a child or another family member |
| `complaint` | unhappy with a product, a fitting or the service |
| `other` | anything else |

- The Router's instructions (`router.md`) gain: "Tag the customer's message with one or two
  topics from the list. Restate what they asked as one short sentence a stranger could read: no
  names, email addresses, phone numbers, order or booking numbers, addresses, or the date of a
  particular booking or delivery. Write the sentence only when one of the topics is `other`;
  otherwise leave it empty. When a Flag is raised, give no topics and an empty sentence."
- `cleanGenericQuestion(text): string | null` (same file), pure: trims; returns null when the text
  is empty, over 150 characters or more than one line; contains `@` anywhere (an email address or
  a social handle); a run of four or more digits, spaces, dashes or dots between digits counting as one
  run (so `9123 4567`, `MP-20261216-0042` and `S1234567D` are refused); a URL (`http`, `www.`);
  or anything `maskSensitive` (`lib/support/mask.ts`, slice 06) would change. It does not try to
  find names: the Router is told, and slice 18 never shows a single Generic question.
- `tagsFromRouter(route): { topics, generic_question } | null`: null when `flags` is non-empty;
  null when `topics` is empty, has more than two entries or repeats one; otherwise the topics and,
  only when `topics` contains `other`, `cleanGenericQuestion(route.generic_question)` (which may be
  null: topics are still stored). For any other topics `generic_question` is null, whatever the
  Router wrote: nothing in v1 uses that text (slice 18 groups `other` only), so it is not kept.

**In the reply job** (slice 06), after the gate:

1. `routeMessage`. Usage is added to the reply's token counts under the Router's model (store
   Router tokens in `support_chats.ai_router_input_tokens` / `ai_router_output_tokens`, summed per
   chat; add to this slice's migration, with `support_chats.handoff_expert text null`).
   Then the tags: when `tagsFromRouter` is not null,
   `update support_chat_messages set topics = $t, generic_question = $q where id = $answers and chat_id = $chat and sender = 'customer' and topics is null`
   (`$answers` is the message this job claimed). A message's tags are written once and never
   replaced. A failed tag write is logged and ignored: tagging never changes the reply, never
   hands off and never counts as a Router failure. A Router answer that fails the schema hands off
   `failed` as below and stores no tags.
2. Any Flag → take the first by the order `distress`, `privacy`, `health`, `language`,
   `wants_person`; `insert_ai_reply` with its Fixed reply, `p_expert = 'fixed:<id>'`,
   `p_model = null`; `handOffChat(id, <its reason>)`. No Expert call. A Flag wins even when
   `parts` is not empty.
3. `unclear`, or no part and no Flag → the `clarify` line as the AI reply
   (`p_expert = 'fixed:clarify'`), no Handoff. If this chat already has a `fixed:clarify` row,
   hand off `outside_knowledge` instead.
4. One or two parts → until slice 13 there is one Expert, `general` (slice 06's prompt, moved to
   `company/chat/experts/general.md`), which answers the first part. Until slice 16, a second
   part is not answered: the reply ends with the `more_questions` line, added by code. `more`
   adds the same line.
   As built: with one Expert a valid route has one part, so the line comes only from `more`, and
   the Expert is told to answer the first two things and nothing after them; told to answer only
   the first, the approved line ("That's your first two questions…") would be false until slice 13.
   The general prompt stays in `lib/support/chat-ai.ts` (slice 08 edits it in parallel); slice 13
   moves it into `company/chat/experts/general.md`.
5. Store `intent` in `support_chats.ai_intent text null` (this slice's migration), replaced on
   each message; the Handoff notice (slice 07) shows it as "Asked about: …", marked as written by
   the AI. `ai_intent` is never counted: it holds only the latest message's intent. Counting reads
   the per-message `topics` (slice 17).

**Migration** (this slice's, with the columns above) on `support_chat_messages`:
`topics text[] null`, `generic_question text null`; constraints:
`sender = 'customer' or (topics is null and generic_question is null)`;
`topics is null or cardinality(topics) between 1 and 2`;
`generic_question is null or ('other' = any(topics) and char_length(generic_question) between 1 and 150 and generic_question !~ '[0-9]{4}' and generic_question !~ '@')`
(`'other' = any(topics)` is null when `topics` is null, so a sentence without topics is refused too)
(a backstop under `cleanGenericQuestion`, not a second list of rules); index
`support_chat_messages (created_at) where topics is not null` for the monthly counts. No new
table and no policy: the table stays server-only (RLS on, no policy, nothing granted to `anon` or
`authenticated`; the service role writes). The 12-month deletion (slice 10) removes the tags with
the message: `support_chat_messages.chat_id` is `on delete cascade`
(`20261024120000_support_chats.sql:90`).

`lib/support/chat-fixed-replies.ts` (slice 06) now reads from `flags.md`; the Checker's `claims`
hit uses the `health` entry.

## Acceptance criteria

- [ ] **A Flag makes no Expert call.** For each Flag, a fake Router answer with that Flag stores
      one `ai` row equal to the Fixed reply, sets its reason, and the fake client saw exactly one
      call (the Router's).
- [ ] **Order of Flags.** `["language", "distress"]` sends the distress reply.
- [ ] **A Flag beats a part.** A Router answer with one part and the `health` Flag stores the
      health Fixed reply and makes no Expert call.
- [ ] **Unclear.** `unclear: true` stores the `clarify` line and leaves `handler = 'ai'`; the same
      answer on the next message hands off `outside_knowledge`.
- [ ] **Bad parts.** Three parts, or two parts for one Expert, hand off `failed`.
- [ ] **Router failures.** A refusal, a timeout, invalid JSON, an unknown Expert id and an unknown
      Flag each hand off `failed` with no `ai` row.
- [ ] **What the Router sees.** Its request has no `tools`, at most 20 messages, and with a
      Customer chat seeded with marker strings in orders and the customer row, none appears in
      the request.
- [ ] **A broken file turns the AI off.** With `flags.md` missing the `privacy` reply,
      `readChatHarness().problems` is non-empty and `startChat` stores `handler = 'team'`.
- [ ] **Unapproved replies.** With one entry `approved: false`, a test email still gets `ai`; an
      address outside the list at share 100 gets `team`.
- [ ] `findClaims()` is empty for every Fixed reply (run over the real file in a test).
- [ ] A test asserts every Flag `reason` is in the migration's `handoff_reason` list (reads both).
- [ ] `preview` screenshots, desktop and phone, of a chat showing the health Fixed reply and its
      handed-off note (sample data).
- [ ] **Tags on the message.** A fake Router answer with no Flag, `topics: ["delivery"]` and
      `generic_question: "How long does delivery take?"` stores `topics = {delivery}` and a null
      `generic_question` on the claimed customer row (fails a version that keeps the text for a
      fixed topic); `topics: ["delivery", "other"]` with "Do you sell pillow sprays?" stores both;
      the `ai` row and the chat row carry neither.
- [ ] **A Flag stores no tags.** For each Flag, a fake Router answer with that Flag and also
      `topics: ["sizing_and_fit"]` and a clean sentence leaves `topics` and `generic_question` null
      on the customer row (fails a version that tags before checking Flags).
- [ ] **Redaction in code.** `cleanGenericQuestion` returns null for "Can jane@example.com change
      it?", "Where is MP-20261216-0042?", "Call me on 9123 4567", "My card 4111 1111 1111 1111",
      "Is S1234567D on file?", "See https://t.example/1" and a two-line text, and returns the text
      for "Which size suits a side sleeper?" and "Do you deliver on Sundays?". In the job, a fake
      Router answer tagged `other` whose `generic_question` has an email stores the topics and a
      null `generic_question`.
- [ ] **Never overwritten.** Two messages answered in turn with different fake topics: the first
      row still holds its own topics after the second reply; running the tag write again for the
      first message with other topics changes nothing; `support_chats` has no topics column.
- [ ] **Tagging never breaks a reply.** Three topics, a repeated topic, an empty list, or a tag
      write that errors each store no tags, and the reply is still sent with `handler = 'ai'`.
- [ ] **The list lives once.** A test asserts the Router's `system` block lists every
      `CHAT_TOPICS` id and the schema's enum equals `CHAT_TOPICS.map((t) => t.id)`, and that the
      list has fewer than 20 entries and ends with `other`.
- [ ] SQL assert `supabase/tests/chat-ai-replies/assert-12-topics.sql` prints `chat slice 12 ok`:
      `topics` on an `ai` or `staff` row is refused; three topics are refused; a
      `generic_question` with `1234` or `@`, without topics, or with `topics = '{delivery}'` (no
      `other`) is refused, and with `'{delivery,other}'` accepted; a chat delete removes
      the tagged message; `anon` and `authenticated` cannot select the column.

## Build notes

- As built (slice 19, round 2): `cleanGenericQuestion` refuses four or more digits in total
  (any Unicode digit, whatever sits between them) and a bare `word.tld` web address, not only a
  run of four; and an Expert `hand_off` for `customer_asked` (a Flag's reason) or `customer_upset`
  clears the tags, as a Flag does. Other Expert hand-offs keep them.

- The `company-sync` skill copies `company/` to Drive for the scheduled agents; `company/chat/` is
  not for them. Check the sync's file list and leave this folder out.
- `company/` is not in the docs-only lane as far as `scripts/pr-risk.mjs` shows; confirm, and if
  it is, add `company/chat/` to `ownerReasons`: a guardrail change waits for the owner.
- The Router adds one Opus call per message at effort `low`, about 2,000 input tokens: under one
  US cent each at $4 per million. Time it in slice 11; the 30-second deadline covers it.
- Tagging rides on that call: about 300 more cached input tokens for the topic list (cache reads
  at $0.20 per million) and about 40 more output tokens per call ($20 per million, under a tenth
  of a US cent). `max_tokens: 500` still fits; check the Router's output length in slice 11.
- Only AI-handled chats are tagged, and only until their Handoff: team-handled chats get no
  Router call (PRD, "Topic tagging"; slice 20 holds the owner's choice).
- `supabase/` changes wait for the owner.
