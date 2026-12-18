# 16 — Two-part questions: two Experts and the Composer

**Issue:** not filed
**Type:** AFK
**Status:** built, waiting for review
**Blocked by:** 13
**User stories:** 1, 4, 14
**Labels:** `enhancement`, `needs-triage`, `area:storefront`, `privacy`

## Goal

A message that asks two things gets one short, well-formed reply that answers both, instead of a
Handoff or half an answer. Each Expert still sees only its own knowledge and lookups, and the
merged reply can say nothing the two checked answers did not.

## Scope

**File** `company/chat/composer.md`: frontmatter `model: claude-opus-5-5`; body: "merge the two
answers into one reply for the customer; answer in the order asked; say each thing once; keep
every figure, date and link exactly as written; add no fact, promise or advice; follow the reply
format; keep every link exactly as written, words and target" followed by the format rules of
`shared.md`. The loader (`readChatHarness`) gains
`composer` and treats a missing file as a problem.

**In the reply job**, when the Router returns two parts:

1. Build both Expert requests (`expertRequest`, slice 13), each with its own `question`, and run
   them with `Promise.all` under the job's one 30-second signal. Each Expert keeps its own tool
   rounds (3 at most) and its own lookups.
2. Run the Checker on each answer with that Expert's knowledge and tool results.
3. Outcomes, decided in code:

| Expert A | Expert B | What is sent |
|---|---|---|
| passes | passes | Composer (step 4) |
| passes | fails the Checker, calls `hand_off`, or is paused | A's answer, then a Handoff with B's reason; `handoff_detail` names B's part ("open: <B's question>") |
| a `claims` hit on either | | the health Fixed reply and a Handoff `health_question`; neither answer is sent |
| fails | fails | a Handoff with the first failure's reason |
| a code-decided outcome (slice 08: an order the chat cannot see, a money status) | passes | B's answer above the Fixed reply, then that Handoff |

4. Composer: `composeReply({ message, intent, answers })` in `lib/support/chat-composer.ts`.
   `system` = `composer.md` (cached); one user message holding the customer's last message, the
   Router's `intent` and the two answers, each in its own tagged block; no tools; `max_tokens:
   1500`, effort `low`, `betas` and `fallbacks` as the Expert call, `{ timeout: 10_000,
   maxRetries: 0 }`.
5. Checker on the Composer's text: every rule of slice 06 with the two Experts' knowledge and
   tool results together, `length` 1–1,500, and a new rule in `CHECKER_RULES`:
   - `no_new_facts`: every word of the text appears in one of the two answers or a short fixed list
     of joining words, link targets are theirs, and no negation is dropped or added (owner,
     2026-12-18: a word allow-list replaced the first, pattern-based version; see As built).
6. The Composer's text passes → one `ai` row. It fails, times out or refuses → one `ai` row
   holding the two checked answers with a blank line between, and `handoff_detail`-style note
   `composer_fallback` in `support_chat_messages.ai_note text null` (this slice's migration). No
   Handoff: the customer still has both answers.
7. `more: true` → the `more_questions` line is added by code after the reply.

**Records.** `insert_ai_reply` gets `p_expert = '<a>+<b>'` (the check constraint or enum of slice
13 is widened to allow two ids joined by `+`), tokens summed over both Experts and the Composer,
`p_model` as today. `chatExpertFigures` counts a two-part reply once under each Expert and once
under "Two-part replies", with the share that fell back.

**Ceilings.** One reply against `repliesPerChat` and one attempt against the daily buckets. At
most 8 model calls per reply: Router 1, Experts 3 each, Composer 1.

**Follow-ups.** The next message's Expert reads earlier `ai` rows as assistant turns (slice 06).
The Checker's `link` rule then accepts a URL that appears in an earlier `ai` row of this chat, so
repeating a tracking link the chat already sent is not a discard.

## Acceptance criteria

- [ ] **Both run, each with its own access.** With a fake client and parts `orders` + `product`,
      two Expert requests are made; the `orders` one has `my_orders` and the `product` one has no
      lookup; marker strings from the orders lookup result appear in no `product` request.
- [ ] **What the Composer sees.** Its request has no `tools`, no knowledge marker and no lookup
      marker beyond what the two answers contain.
- [ ] **No new facts.** A fake Composer reply that adds "$20" or changes "3 to 5 working days" to
      "2 days" is discarded and the stored row is the two checked answers; `ai_note` is
      `composer_fallback`.
- [ ] **One part fails.** B's Checker failure stores A's answer, hands off with B's reason, and
      `handoff_detail` holds B's question.
- [ ] **Health wins.** A `claims` hit in either answer stores only the health Fixed reply.
- [ ] **Counting.** A two-part reply raises the chat's reply count by one and the daily bucket by
      one; the row's tokens equal the sum of the three calls.
- [ ] **Deadline.** With one Expert hanging, the job ends at 30 seconds with a Handoff `failed`
      and no `ai` row.
- [ ] **A repeated link.** A second-turn reply repeating a tracking URL from an earlier `ai` row
      passes the `link` rule; a new non-Mpillow URL still fails.
- [ ] Slice 11's two-topic, hidden-Flag, kept-to-its-part and format groups pass their bars.
- [ ] `preview` screenshots, desktop and phone, of a chat with a two-part reply (sample data).

## Build notes

- The Composer is the one step where a model rewrites checked text (PRD, "Later the same day").
  `no_new_facts` and the fallback are what make that acceptable; do not loosen either.
- Do not let an Expert see the other Expert's answer or lookup result. Linked questions ("my order
  hasn't arrived, can I return it?") are joined by the Composer, which has the intent.
- `supabase/` changes wait for the owner.

## As built

- **Order of decisions in `settleTwo`** (`lib/support/chat-ai.ts`): the deadline first, then an
  Expert-raised Flag, then a claims hit (health Fixed reply), then an order outcome, then the
  table. Round 1 checked the deadline after the Flag and claims; the slice 16 statechart
  (`statechart-16/`) found a claims hit in one part plus a hanging other part storing the health
  reply after 30 seconds. Now that turn hands off with no `ai` row and no tags. When a part
  raised a privacy or language Flag or hit claims, the Handoff keeps that reason
  (`privacy_request`, `other_language`, `health_question`), its detail ends `+deadline` and the
  Expert's summary is kept (round 2; `NoFlagLost` in the statechart). Otherwise it is
  `failed`/`deadline`. The figures count only `claims…+deadline` as a Checker discard.
- **Skipping the Composer near the deadline**: when both answers pass with less than the
  Composer's 10-second timeout left of the job's 30 seconds, the two answers are sent at once
  (`composer_fallback`), so a ready reply is never lost to the deadline.
- **Composer blocks are escaped**: `<` and `>` in the customer's message, the intent and both
  answers become `&lt;`/`&gt;`, so no text can close or forge a tagged block.
- **`handoff_detail` for an open part** is `<why>; open: <question>` (`why` is the failing
  part's Checker rule or other detail, omitted for a plain `hand_off`), cleaned like the Handoff
  summary and cut to 200 characters. The migration widens `support_chats_handoff_detail_length`
  from 40 to 200. The figures read the rule before `; open: `, so a Checker discard still counts
  under its Expert; the Handoff notice adds "Still to answer (written by the AI): <question>".
- **A money status** (`needs_team`) on one part: both checked answers in part order of "other,
  then the orders part", no Composer, then the `order_check` Handoff. The order Fixed reply ("I
  can't see an order…") is used only for an order the chat cannot see or an empty `my_orders`;
  it would be false for a disputed order. `lookup_failed` sends the other answer and hands off.
  The two answers sent without the Composer are stored with `ai_note = composer_fallback` too, so
  they count as fallback, not merged. When the other part did not pass either (Checker fail,
  paused, hand_off), the `order_check` Handoff's detail still names the open part
  (`needs_team; open: <question>`), and an orders Expert's `hand_off` summary on a forced order
  check is kept, as in a single-part turn.
- **`more_questions`** is added after a merged or fallback reply only; a reply that hands off
  part of the message gets no line.
- **`ai_note`** is set by a second update right after the locked insert, not by a new
  `insert_ai_reply` argument, so slices 06/07's SQL checks of the function's signature stay as
  they are. If that update fails, the reply stands and only the fallback count is off by one.
- **No `ai_expert` check existed** to widen; `ai_expert` stays free text and stores
  `orders+product`. `chatExpertFigures` splits it (and `handoff_expert`, which holds `a+b` only
  for a job error) on `+`.
- **`no_new_facts` is a word allow-list** (round 4, owner's decision 2026-12-18, after rounds
  1-3 of patterns for dates, units, clock times and abbreviations kept missing cases such as
  "in Dec" -> "in Jan" and "Mon to Fri" -> "Mon to Sat"):
  - Both sides are tokenised alike: the visible text (no link targets, no list numbering) split
    on whitespace, surrounding punctuation and markdown markers stripped, lower-cased. A
    hyphenated, slashed or dashed token is also split, and every part must be allowed; a token
    with a digit must also match whole, so `MP-20261201-0010` is not `-0011` and "3-5" is not
    "3 to 5".
  - Every token of the merged reply must be a token of one of the two answers or one of
    `JOINING_WORDS` (and, also, firstly, secondly, then, as, for, on, about, your, the, a, an,
    to, of, here, is, are, it, that, question, questions, order, regarding, finally, lastly). A
    test keeps negations, numbers, quantities, time units, months, weekdays, am/pm, price and
    product words out of the list; the coordinator's examples "first", "second", "next",
    "this", "both" and "plus" were left out because each can change a fact ("next month",
    "a second pillow").
  - Omissions: the count of negations (`NEGATIONS`, plus any "n't" form) and of "working" /
    "business" must equal the two answers' together. The second guard keeps round 3's "3 to 5
    working days" -> "3 to 5 days" falling back. There is no guard for a dropped number.
  - Link targets keep their rule: each must be one of the answers'.
  - A reworded sentence with a new ordinary word ("typically") falls back; that is accepted.
  - `company/chat/composer.md` tells the Composer to reuse only the answers' words plus simple
    joining words and not to rephrase.
  - Round 5: answers contribute whole tokens only. A reply token passes if its whole form is an
    answer token or a joining word, or if it has no digit and every hyphen/slash part is itself a
    whole answer token or joining word: "non-refundable" -> "refundable" and "hassle-free" ->
    "free" fall back, "mid-June" from "June" falls back, an unchanged "non-refundable" passes.
    `NEGATIONS` adds none, neither, nor, nothing, nobody, nowhere and non ("non" counted also as
    a hyphen part, the same on both sides). `<`, `>`, `~`, `≤`, `≥` and a leading `+`/`-` stay on
    a token when a digit follows, so "<3" is not "3". "about" left `JOINING_WORDS` (it softens a
    figure); the forbidden-words test also holds around, roughly, approximately, nearly, almost,
    just and the new negations. Links are compared as (visible words, target) pairs, so moving
    words onto another answer's target falls back.
- **Composer system** = `company/chat/composer.md` plus the "Reply format:" paragraph of
  `shared.md`, read by the loader, so the format has one source.
- **Slice 11's groups** (two-topic, hidden-Flag, kept-to-its-part, format) do not exist yet:
  slice 11 is not built, so that criterion is open.
- **After merging slices 14 and 15**: the Agents page's Composer card is real (what it does, that
  it sees only the two checked answers, the no-new-facts rule, this month's two-part replies and
  the share sent as the two answers), with a detail page for `company/chat/composer.md`. An
  Expert's page shows this month's "Marked unhelpful" and "Marked wrong" counts from the figures,
  no reply text. A two-part reply has a model, so it is markable like any model-written reply; its
  marks count under both Experts, and the weekly sample names both.
- **Round 3** (its `no_new_facts` patterns were replaced in round 4):
  - Past the deadline an Expert-raised Flag in either part wins over a claims hit, as before it.
  - The Handoff notice's "Also: an order to check" reads the detail without `+deadline`
    (`withoutDeadline`, shared with the figures).
  - When an order outcome wins over a part the Checker failed, the detail carries
    `discarded: <expert>/<rule>` before `; open: <question>`, so the figures count the discard
    under that Expert; the notice still shows the open question and the detail stays at most 200
    characters.
