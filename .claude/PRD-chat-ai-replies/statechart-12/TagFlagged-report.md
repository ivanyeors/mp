# ChatRouter

TLC reached 10,471 states, more than the chart budget of 500, so the chart draws only the bug paths: 4 states and 3 arrows.

## NoTagsOnFlag breaks
The shortest path has 3 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the Router answers: Team has the chat after a Fixed reply

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, NeverForgotten, FlagNeverAnsweredByModel, FixedReplyMeansTeam, ClarifyOnce, TagsWrittenOnce, NoDeadlock
