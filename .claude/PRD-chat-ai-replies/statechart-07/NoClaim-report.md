# ChatHandoff

TLC reached 1,107 states, more than the chart budget of 500, so the chart draws only the bug paths: 3 states and 4 arrows.

## OneHandoffNotice breaks
The shortest path has 5 steps:
0. AI waiting for the customer
1. the customer taps Talk to the team: Team has the chat, notice not posted yet
2. a poll claims the notice: Team has the chat, notice not posted yet
3. a poll claims the notice: Team has the chat, notice not posted yet
4. Telegram accepts the notice: Team has the chat, notice posted
5. Telegram accepts the notice: Team has the chat, notice posted

## Rules that hold
NoAiReplyAfterTeam, FirstReasonKept, NoticeOnlyWhenOwed, NeverForgotten, OneReplyPerTurn, NoDeadlock
