# 12 — The Router, Flags and Fixed replies

**Issue:** not filed
**Type:** AFK, then HITL (the owner approves each Fixed reply)
**Status:** not started
**Blocked by:** 07
**User stories:** 1, 3, 13
**Labels:** `enhancement`, `needs-triage`, `area:storefront`, `privacy`

## Goal

Before any model writes an answer, a small model reads the customer's message and either picks who
should answer or raises a Flag. A Flag sends wording the owner approved and brings in the team, so
a health question, a privacy request, a distress message or a message in another language never
gets a model-written answer and never gets silence.

## Scope

**Files** (new folder `company/chat/`; the chat reads them at run time and slice 14 shows them):

- `company/chat/router.md`: frontmatter `model: claude-haiku-5-5`; body is the Router's
  instructions: the Experts by id with one line each, the Flags with examples, "choose one Expert
  or raise Flags; write nothing for the customer".
- `company/chat/flags.md`: frontmatter list, one entry per Flag:

| `id` | Raised when | `reason` | Notice head |
|---|---|---|---|
| `health` | pain, a condition, surgery, a symptom, "will it help my …" | `health_question` | 🙋 |
| `privacy` | delete, access, correct or export my data; unsubscribe; stop contacting me | `privacy_request` | 🔒 |
| `distress` | self-harm, an emergency, acute symptoms | `distress` | 🚨 |
| `language` | the message is not in English | `other_language` | 🙋 |
| `wants_person` | asks for a person, a manager, a call | `customer_asked` | 🙋 |
| `two_topics` | needs two Experts at once | `other` | 🙋 |

  Each entry also has `reply` (the Fixed reply) and `meaning` (plain words for the Agents page).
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

**Model list.** Add Claude Haiku 5.5 to `AI_MODELS` (`lib/ai/models.ts`): id `claude-haiku-5-5`,
$0.10 input and $0.50 output per million tokens. Check which screens list `AI_MODELS` (the AI
writing panel) and keep Haiku out of the writer picker if it would appear there.

**The Router call** — `routeMessage(transcript, harness)` in `lib/support/chat-router.ts`:

- `client.messages.create`, model from `router.md`, `max_tokens: 300`,
  `output_config: { effort: "low", format: { type: "json_schema", schema } }` with
  `{ expert: <enum of Expert ids> | null, flags: <enum of Flag ids>[] }`,
  `additionalProperties: false`. Fetch the structured-outputs page before writing the call and
  copy its shape (`typescript/claude-api/tool-use.md` in the `claude-api` skill).
- Input: the Router's instructions as the cached `system` block; the last four messages of the
  transcript (masked already) as the conversation, so "yes, the second one" can be routed. No
  customer record, no lookup result, no tools.
- Haiku 5.5 has no server-side refusal fallback: `stop_reason: "refusal"`, a timeout
  (`{ timeout: 8_000, maxRetries: 1 }`) or output that fails the schema → hand off `failed`.
- Parse with zod in code as well; an unknown Expert id or Flag id → `failed`.

**In the reply job** (slice 06), after the gate:

1. `routeMessage`. Usage is added to the reply's token counts under the Router's model (store
   Router tokens in `support_chats.ai_router_input_tokens` / `ai_router_output_tokens`, summed per
   chat; add to this slice's migration, with `support_chats.handoff_expert text null`).
2. Any Flag → take the first by the order `distress`, `privacy`, `health`, `language`,
   `wants_person`, `two_topics`; `insert_ai_reply` with its Fixed reply, `p_expert = 'fixed:<id>'`,
   `p_model = null`; `handOffChat(id, <its reason>)`. No Expert call.
3. No Flag and an Expert → until slice 13 there is one Expert, `general` (slice 06's prompt, moved
   to `company/chat/experts/general.md`).
4. `expert: null` with no Flag → hand off `outside_knowledge`.

`lib/support/chat-fixed-replies.ts` (slice 06) now reads from `flags.md`; the Checker's `claims`
hit uses the `health` entry.

## Acceptance criteria

- [ ] **A Flag makes no Expert call.** For each Flag, a fake Router answer with that Flag stores
      one `ai` row equal to the Fixed reply, sets its reason, and the fake client saw exactly one
      call (the Router's).
- [ ] **Order of Flags.** `["language", "distress"]` sends the distress reply.
- [ ] **Router failures.** A refusal, a timeout, invalid JSON, an unknown Expert id and an unknown
      Flag each hand off `failed` with no `ai` row.
- [ ] **What the Router sees.** Its request has no `tools`, at most four messages, and with a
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
- The Router adds one call per message, about a second; the 30-second deadline covers it.
- `supabase/` changes wait for the owner.
