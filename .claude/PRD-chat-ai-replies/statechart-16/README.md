# Statechart: two-part replies and the Composer (slice 16)

TLA+ model of one website chat turn whose message the Router splits into two
parts, extending slice 12's model (`../statechart-12/ChatRouter.tla`) with:
both Experts running at once under one 30-second timer, each part ending in a
pass, a failure, a Flag-like hand-off (`upset`), an Expert-raised Flag, a
claims hit or an order outcome; the deadline aborting whatever still runs;
code deciding what to send (`settleTwo`); and the Composer, whose merged reply
or the two answers (`composer_fallback`) is one locked `insert_ai_reply`. The
team can take the chat, the chat can end, and the stale sweep can run at any
point.

Rules (each an INVARIANT in `ChatTwoPart.tla`): no AI reply after the team
takes the chat; one reply per turn; never forgotten; a Flag or claims hit in
either part wins over every part; the Composer only ever merges two passed
answers; a Fixed reply means the team; no ai row after the deadline; one
Handoff per chat (one notice, the first reason kept); no tags on a turn ended
by a Flag, a claims hit or a Flag-like hand-off; a Flag or claims hit in a
part is never lost to the deadline (`NoFlagLost`, round 2).

- `Fixed.cfg`, `Fixed-report.md`: the code as built, two customer messages.
  Every rule holds (160,725 states).
- `Round1DeadlineAfterFlag.cfg`, `-report.md`, `round1-chart.mmd`: round 1 of
  this slice checked the deadline after the Flag and claims checks. One part
  hit claims, the other hung, the deadline passed, and the health Fixed reply
  was still stored (`NoRowAfterDeadline` breaks, 6 steps). Replayed as the
  vitest "statechart-16 path" in `lib/support/__tests__/chat-two-part.test.ts`,
  which failed on that code and passes now that `settleTwo` checks the
  deadline first.
- `Round1DeadlineDropsFlag.cfg`, `-report.md`: the first fix for that (round 1
  as committed) checked the deadline first but handed off as `failed`, so a
  part's privacy, language or health Flag lost its reason (`NoFlagLost`
  breaks, 6 steps). Round 2 hands off with the Flag's reason and a detail
  ending `+deadline`, still with no row (`DeadlineKeepsFlag`). Replayed by the
  privacy and language "other part hangs" tests and the statechart-16 path test
  in `chat-two-part.test.ts`.

One deliberately broken config per new rule, each of which breaks it
(one message):

- `Unlocked.cfg`: the reply stored without the locked insert
  (`NoAiReplyAfterTeam`, `FixedReplyMeansTeam` break).
- `ComposeOverFlag.cfg`: the Composer runs when one part passed and the other
  raised a Flag or hit claims (`ComposerOnlyOnTwoPasses`, `FlagWinsOverParts`).
- `DeadlineIgnored.cfg`: no deadline check before storing (`NoRowAfterDeadline`).
- `InsertPerPart.cfg`: each checked answer stored as its own row
  (`OneReplyPerTurn`).
- `TagsIgnoreParts.cfg`: tags written although a part handed off for a
  Flag-like reason (`NoTagsOnFlag`).

The model leaves out: the single-part path (slice 12's model), the Handoff
notice's claim and lease (slice 07's model), the Checker's rules (each is a
result of `PartEnds`), and which Expert a Handoff names.

Run one from the repository root:

```bash
sh .claude/skills/statechart/scripts/statechart \
  .claude/PRD-chat-ai-replies/statechart-16/ChatTwoPart.tla \
  --config .claude/PRD-chat-ai-replies/statechart-16/Fixed.cfg \
  --view .claude/PRD-chat-ai-replies/statechart-16/view.mjs --out /tmp/sc16
```
