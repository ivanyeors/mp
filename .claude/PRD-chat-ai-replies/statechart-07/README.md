# Statechart: Handoff and takeover (slice 07)

TLA+ model of a website chat from the AI side to the team, extending the slice
06 model with: the customer taps "Talk to the team", the AI's `hand_off` tool
(with or without a short reply), the Handoff notice in Telegram (claim, post,
Telegram failure, a lease that runs out, two pollers retrying) and a Team reply,
which moves the chat with no notice.

- `ChatHandoff.tla`: the model; each action names the code it stands for.
- `Fixed.cfg` and `Fixed-report.md`: the code as built, two customer messages.
  Every rule holds (863 states, over the chart budget).
- `Chart.cfg`, `Chart-report.md`, `chart.mmd`: the same with one message, small
  enough to draw.
- `NoClaim.cfg`: no notice claim. Two pollers post two notices
  (`OneHandoffNotice` breaks).
- `NoConditional.cfg`: Handoff writes not conditional on `handler = 'ai'`. A
  second Handoff overwrites the first reason (`FirstReasonKept` breaks).
- `UnlockedToolText.cfg`: the hand_off tool's short reply stored without the
  locked `insert_ai_reply`. An AI row lands after the team has the chat
  (`NoAiReplyAfterTeam`, `NeverForgotten` break).

Run again, from this folder:

```bash
sh ../../skills/statechart/scripts/statechart ChatHandoff.tla --config Fixed.cfg --view view.mjs --out /tmp/out-fixed
```
