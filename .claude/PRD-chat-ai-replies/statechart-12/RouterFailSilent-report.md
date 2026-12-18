# ChatRouter

TLC reached 8,401 states, more than the chart budget of 500, so the chart draws only the bug paths: 3 states and 3 arrows.

## NeverForgotten breaks
The shortest path has 3 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the Router fails (refusal, timeout, bad output): AI waiting for the customer

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, FlagNeverAnsweredByModel, FixedReplyMeansTeam, ClarifyOnce, NoTagsOnFlag, TagsWrittenOnce, NoDeadlock
