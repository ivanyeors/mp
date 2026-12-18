# ChatTwoPart

TLC reached 969 states, more than the chart budget of 500, so the chart draws only the bug paths: 6 states and 6 arrows.

## NoAiReplyAfterTeam breaks
The shortest path has 4 steps:
0. AI waiting for the customer
1. the customer sends a message: Reply job queued
2. the reply job starts: Router reading the chat
3. the team replies in Telegram: Team has the chat
4. the Router raises a Flag: its Fixed reply: Team has the chat after a Fixed reply

## FixedReplyMeansTeam breaks
The shortest path has 4 steps:
0. AI waiting for the customer
1. the customer sends a message: Reply job queued
2. the reply job starts: Router reading the chat
3. the chat ends: Chat ended
4. the Router raises a Flag: its Fixed reply: Chat ended

## Rules that hold
OneReplyPerTurn, NeverForgotten, FlagWinsOverParts, ComposerOnlyOnTwoPasses, NoRowAfterDeadline, OneHandoff, NoTagsOnFlag, NoFlagLost, NoDeadlock
