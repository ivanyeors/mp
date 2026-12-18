# ChatRouter

TLC reached 12,917 states, more than the chart budget of 500, so the chart draws only the bug paths: 5 states and 4 arrows.

## NoTagsOnFlag breaks
The shortest path has 4 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the Router answers: Expert answering
4. the Checker finds a health claim: the health Fixed reply: Team has the chat after a Fixed reply

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, NeverForgotten, FlagNeverAnsweredByModel, FixedReplyMeansTeam, ClarifyOnce, TagsWrittenOnce, NoDeadlock
