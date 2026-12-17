# 12 — The Router, Flags and Fixed replies

**Issue:** not filed
**Type:** AFK, then HITL (the owner approves each Fixed reply)
**Status:** not started
**Blocked by:** 07
**User stories:** 1, 3, 13
**Labels:** `enhancement`, `needs-triage`, `area:storefront`, `privacy`

## Goal

Before any model writes an answer, a model reads the chat, works out what the customer is asking,
and either sends each part to the Expert who should answer or raises a Flag. A Flag sends wording the owner approved and brings in the team, so
a health question, a privacy request, a distress message or a message in another language never
gets a model-written answer and never gets silence.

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
  Start from the drafts in the PRD ("Fixed replies (drafts)"), shown to the owner on 2026-12-17;
  no medical words in any of them. The owner approves each
  (PRD Question 6); until approved an entry has `approved: false` and the loader refuses to start
  AI replies outside the Test emails list.

**Loader** `lib/support/chat-experts.ts`: `readChatHarness()` parses the files with a zod schema
(the pattern of `lib/company/roster.ts`), returns `{ router, flags, problems[] }`, and is cached
per deployment. Any problem (a missing reply, an unknown reason, a duplicate id) makes
`chatHandlerAtStart` return `team`: a broken file turns the AI off, it never runs half-configured.
Confirm `company/chat/**` is traced into the chat routes' bundle (`outputFileTracingIncludes` in
`next.config`), as the Agents page already needs for `company/`.

**Model list.** The Router runs on Claude Opus 5.5, already in `AI_MODELS`. Also add Claude Haiku
5.5 (`claude-haiku-5-5`, $0.10 input and $0.50 output per million tokens) so slice 11 can score
it as a cheaper Router; keep it out of the writer picker if `AI_MODELS` feeds one.

**The Router call** — `routeMessage(transcript, harness)` in `lib/support/chat-router.ts`:

- `client.messages.create`, model from `router.md`, `max_tokens: 500`,
  `output_config: { effort: "low", format: { type: "json_schema", schema } }` with
  `{ intent: string, parts: { expert: <enum of Expert ids>, question: string }[], more: boolean, unclear: boolean, flags: <enum of Flag ids>[] }`,
  `additionalProperties: false`. `intent` is one sentence for Staff and the Composer, never shown
  to the customer; `question` is that part in the customer's own terms; `more` is true when the
  message asks more than two things. In code: `parts` longer than two, or two parts naming the
  same Expert, → `failed`. Fetch the structured-outputs page before writing the call and
  copy its shape (`typescript/claude-api/tool-use.md` in the `claude-api` skill).
- Input: the Router's instructions as the cached `system` block; the chat so far (the last 20
  messages, masked already) as the conversation, so "yes, the second one" and a question that
  builds on an earlier answer can be routed. No customer record, no lookup result, no tools.
- `betas` and `fallbacks` as the Expert call when the model is Opus 5.5 (Haiku 5.5 has no
  server-side refusal fallback). `stop_reason: "refusal"`, a timeout
  (`{ timeout: 8_000, maxRetries: 1 }`) or output that fails the schema → hand off `failed`.
- Parse with zod in code as well; an unknown Expert id or Flag id → `failed`.

**In the reply job** (slice 06), after the gate:

1. `routeMessage`. Usage is added to the reply's token counts under the Router's model (store
   Router tokens in `support_chats.ai_router_input_tokens` / `ai_router_output_tokens`, summed per
   chat; add to this slice's migration, with `support_chats.handoff_expert text null`).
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
5. Store `intent` in `support_chats.ai_intent text null` (this slice's migration), replaced on
   each message; the Handoff notice (slice 07) shows it as "Asked about: …", marked as written by
   the AI.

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

## Build notes

- The `company-sync` skill copies `company/` to Drive for the scheduled agents; `company/chat/` is
  not for them. Check the sync's file list and leave this folder out.
- `company/` is not in the docs-only lane as far as `scripts/pr-risk.mjs` shows; confirm, and if
  it is, add `company/chat/` to `ownerReasons`: a guardrail change waits for the owner.
- The Router adds one Opus call per message at effort `low`, about 2,000 input tokens: under one
  US cent each at $4 per million. Time it in slice 11; the 30-second deadline covers it.
- `supabase/` changes wait for the owner.
