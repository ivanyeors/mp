# ChatRouter

TLC reached 9,983 states, more than the chart budget of 500, so the chart draws only the bug paths: 6 states and 8 arrows.

## NoAiReplyAfterTeam breaks
The shortest path has 4 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the team replies in Telegram: Team has the chat
4. the Router answers: Team has the chat after a Fixed reply

## FixedReplyMeansTeam breaks
The shortest path has 4 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the customer sends a message: AI answering
4. the Router answers: AI answering

## NeverForgotten breaks
The shortest path has 6 steps:
0. AI waiting for the customer
1. the customer sends a message: AI answering
2. the reply job starts: Router reading the chat
3. the customer sends a message: AI answering
4. the reply job starts: Router reading the chat
5. the Router answers: AI waiting, clarify line sent
6. the Router answers: AI waiting, clarify line sent

## Rules that hold
OneReplyPerTurn, FlagNeverAnsweredByModel, ClarifyOnce, NoTagsOnFlag, TagsWrittenOnce, NoDeadlock
