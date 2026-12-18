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

What the lease assumes: `LeaseExpires` only takes a claim whose poster is
idle (died or finished), so the model assumes a claim never runs out while
its poster is still posting. The code makes that true by stamping
`handoff_notice_claimed_at` from the real clock at claim time
(`handoffClock`, not the job's `now`, which the daily job reads once at its
start) and by its Telegram call: two tries of at most 5 s each
(`TELEGRAM_TIMEOUT_MS`) inside the 30 s lease. If a post ever outlives the
lease anyway, the second notice can still post, but the "posted" write only
lands while the poster holds the claim it took, so the first stored notice
id is never overwritten and replies to it still reach the chat. The tests
"a claim taken by a job whose clock reading is stale is not taken again by
a poll a moment later" and "a poster whose claim ran out does not overwrite
the notice another poster stored" check both.

Not modelled: a chat that ends or gets a Team reply before its notice
posts. The code then owes no notice (`noticeOwed`: open, no
`team_replied_at`).

Run again, from this folder:

```bash
sh ../../skills/statechart/scripts/statechart ChatHandoff.tla --config Fixed.cfg --view view.mjs --out /tmp/out-fixed
```
