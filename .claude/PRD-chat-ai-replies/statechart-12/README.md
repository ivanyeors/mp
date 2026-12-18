# Statechart: Router, Flags and Chat topics (slice 12)

TLA+ model of one website chat turn going through the Router before an Expert,
extending the slice 07 model with: the Router call (it can fail), a Flag that
sends a Fixed reply and hands off in one locked write, the clarify line (once
per chat, then a Handoff), the Checker's claims rule (the health Fixed reply
after an Expert call), a job whose own Handoff write fails (left for the stale
sweep, so the same message's job can run again), and the Chat topics tag on
the customer's message.

The tag step (round 2): tags are written as the job ends
(`replyToCustomer`'s finally), only when that job's own reply or Handoff write
landed (outcome `replied` or `handed_off`), and never when the turn ended in a
Fixed reply, by a Flag or by the Checker's claims rule. Round 1 wrote them as
soon as the Router answered, so a claims hit left a health-flagged message
with topics (`TagEarly.cfg`).

- `ChatRouter.tla`: the model; each action names the code it stands for.
- `view.mjs`: state and step labels for the reports.
- `Fixed.cfg` and `Fixed-report.md`: the code as built, two customer messages.
  Every rule holds (7,219 states).
- `Chart.cfg`, `Chart-report.md`, `chart.mmd`: the same with one message,
  small enough to draw (223 states).

One deliberately broken config per new rule, each of which breaks it:

- `FlagUnlocked.cfg`: the Fixed reply stored without the locked
  `insert_ai_reply`. An AI row lands after the team has the chat
  (`NoAiReplyAfterTeam`, `NeverForgotten`, `FixedReplyMeansTeam` break).
- `FlagAfterParts.cfg`: parts answered before the Flag is checked. An Expert
  answers a flagged message (`FlagNeverAnsweredByModel` breaks).
- `ClarifyAlways.cfg`: no check for an earlier clarify line. The chat is asked
  to clarify twice (`ClarifyOnce` breaks).
- `TagFlagged.cfg`: tags written even when the turn ends in a Fixed reply
  (`NoTagsOnFlag` breaks).
- `TagEarly.cfg`: round 1's code, tags written when the Router answers. The
  Checker then sends the health Fixed reply and the message keeps its topics
  (`NoTagsOnFlag` breaks).
- `TagUnlanded.cfg`: tags written by a job whose own write did not land. Its
  Handoff write fails, it tags, the rerun ends in the health Fixed reply
  (`NoTagsOnFlag` breaks).
- `TagOverwrite.cfg`: the tag update without `topics is null`, and tags from a
  job whose write did not land. The rerun rewrites the tags (`TagsWrittenOnce`
  breaks). With only `topics is null` removed, every rule still holds: only
  the job whose write landed tags, and one job per message wins the locked
  write, so the guard is a second line under that rule.
- `RouterFailSilent.cfg`: a Router failure ends the job without a Handoff.
  The customer waits for nobody (`NeverForgotten` breaks).

Run one from the repository root:

```bash
sh .claude/skills/statechart/scripts/statechart \
  .claude/PRD-chat-ai-replies/statechart-12/ChatRouter.tla \
  --config .claude/PRD-chat-ai-replies/statechart-12/Fixed.cfg \
  --view .claude/PRD-chat-ai-replies/statechart-12/view.mjs --out /tmp/sc12
```
