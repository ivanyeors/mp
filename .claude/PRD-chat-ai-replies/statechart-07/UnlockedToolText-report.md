# ChatHandoff

TLC reached 1,184 states, more than the chart budget of 500, so the chart draws only the bug paths: 3 states and 6 arrows.

## NoAiReplyAfterTeam breaks
The shortest path has 4 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: AI answering
3. the customer taps Talk to the team: Team has the chat, notice not posted yet
4. the AI hands off with a short reply: Team has the chat, notice not posted yet

## NeverForgotten breaks
The shortest path has 6 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: AI answering
3. the customer sends a message: AI answering
4. the reply job starts: AI answering
5. the AI reply is stored or discarded: AI waiting for the customer
6. the AI hands off with a short reply: AI waiting for the customer

## Rules that hold
OneHandoffNotice, FirstReasonKept, NoticeOnlyWhenOwed, OneReplyPerTurn, NoDeadlock
