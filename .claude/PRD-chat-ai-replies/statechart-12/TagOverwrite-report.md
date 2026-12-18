# ChatRouter

TLC reached 11,721 states, more than the chart budget of 500, so the chart draws only the bug paths: 5 states and 6 arrows.

## TagsWrittenOnce breaks
The shortest path has 7 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the Router answers: Expert answering
4. the reply job dies: AI answering
5. the same message's job runs again: AI answering
6. the reply job starts: Router reading the chat
7. the Router answers: AI waiting, clarify line sent

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, NeverForgotten, FlagNeverAnsweredByModel, FixedReplyMeansTeam, ClarifyOnce, NoTagsOnFlag, NoDeadlock
