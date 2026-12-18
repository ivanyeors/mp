# Statechart: Router, Flags and Chat topics (slice 12)

TLA+ model of one website chat turn going through the Router before an Expert,
extending the slice 07 model with: the Router call (it can fail), a Flag that
sends a Fixed reply and hands off in one locked write, the clarify line (once
per chat, then a Handoff), the "more questions" case answered by one Expert,
and the Chat topics tag on the customer's message (only when nothing was
flagged, written once).

- `ChatRouter.tla`: the model; each action names the code it stands for.
- `view.mjs`: state and step labels for the reports.
- `Fixed.cfg` and `Fixed-report.md`: the code as built, two customer messages.
  Every rule holds.
- `Chart.cfg`, `Chart-report.md`, `chart.mmd`: the same with one message,
  small enough to draw (225 states).

One deliberately broken config per new rule, each of which breaks it:

- `FlagUnlocked.cfg`: the Fixed reply stored without the locked
  `insert_ai_reply`. An AI row lands after the team has the chat
  (`NoAiReplyAfterTeam`, `NeverForgotten`, `FixedReplyMeansTeam` break).
- `FlagAfterParts.cfg`: parts answered before the Flag is checked. An Expert
  answers a flagged message (`FlagNeverAnsweredByModel` breaks).
- `ClarifyAlways.cfg`: no check for an earlier clarify line. The chat is asked
  to clarify twice (`ClarifyOnce` breaks).
- `TagFlagged.cfg`: tags written before the Flag check (`NoTagsOnFlag`
  breaks).
- `TagOverwrite.cfg`: the tag update without `topics is null`. A rerun job
  rewrites the tags (`TagsWrittenOnce` breaks).
- `RouterFailSilent.cfg`: a Router failure ends the job without a Handoff.
  The customer waits for nobody (`NeverForgotten` breaks).

Run one from the repository root:

```bash
sh .claude/skills/statechart/scripts/statechart \
  .claude/PRD-chat-ai-replies/statechart-12/ChatRouter.tla \
  --config .claude/PRD-chat-ai-replies/statechart-12/Fixed.cfg \
  --view .claude/PRD-chat-ai-replies/statechart-12/view.mjs --out /tmp/sc12
```
