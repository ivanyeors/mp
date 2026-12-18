# ChatRouter

TLC reached 10,255 states, more than the chart budget of 500, so the chart draws only the bug paths: 4 states and 4 arrows.

## FlagNeverAnsweredByModel breaks
The shortest path has 4 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the Router answers: Expert answering
4. the Expert's reply is stored or discarded: AI waiting for the customer

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, NeverForgotten, FixedReplyMeansTeam, ClarifyOnce, NoTagsOnFlag, TagsWrittenOnce, NoDeadlock
