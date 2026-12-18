# ChatHandoff

TLC reached 1,663 states, more than the chart budget of 500, so the chart draws only the bug paths: 2 states and 2 arrows.

## FirstReasonKept breaks
The shortest path has 2 steps:
0. AI waiting for the customer
1. the customer taps Talk to the team: Team has the chat, notice not posted yet
2. the customer taps Talk to the team: Team has the chat, notice not posted yet

## Rules that hold
NoAiReplyAfterTeam, OneHandoffNotice, NoticeOnlyWhenOwed, NeverForgotten, OneReplyPerTurn, NoDeadlock
