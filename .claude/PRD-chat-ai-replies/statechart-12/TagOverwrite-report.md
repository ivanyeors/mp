# ChatRouter

TLC reached 15,507 states, more than the chart budget of 500, so the chart draws only the bug paths: 6 states and 7 arrows.

## TagsWrittenOnce breaks
The shortest path has 7 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the Router answers: Expert answering
4. the job's own Handoff write fails (left for the stale sweep): AI answering
5. the same message's job runs again: AI answering
6. the reply job starts: Router reading the chat
7. the Router answers: AI waiting, clarify line sent

## NoTagsOnFlag breaks
The shortest path has 8 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the Router answers: Expert answering
4. the job's own Handoff write fails (left for the stale sweep): AI answering
5. the same message's job runs again: AI answering
6. the reply job starts: Router reading the chat
7. the Router answers: Expert answering
8. the Checker finds a health claim: the health Fixed reply: Team has the chat after a Fixed reply

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, NeverForgotten, FlagNeverAnsweredByModel, FixedReplyMeansTeam, ClarifyOnce, NoDeadlock
