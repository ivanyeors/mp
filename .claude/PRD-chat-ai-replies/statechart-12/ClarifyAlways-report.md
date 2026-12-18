# ChatRouter

TLC reached 8,285 states, more than the chart budget of 500, so the chart draws only the bug paths: 4 states and 4 arrows.

## ClarifyOnce breaks
The shortest path has 6 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the Router answers: AI waiting, clarify line sent
4. the customer sends a message: AI answering
5. the reply job starts: Router reading the chat
6. the Router answers: AI waiting, clarify line sent

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, NeverForgotten, FlagNeverAnsweredByModel, FixedReplyMeansTeam, NoTagsOnFlag, TagsWrittenOnce, NoDeadlock
