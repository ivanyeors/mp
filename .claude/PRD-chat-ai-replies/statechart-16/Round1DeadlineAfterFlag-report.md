# ChatTwoPart

TLC reached 1,011 states, more than the chart budget of 500, so the chart draws only the bug paths: 7 states and 6 arrows.

## NoRowAfterDeadline breaks
The shortest path has 6 steps:
0. AI waiting for the customer
1. the customer sends a message: Reply job queued
2. the reply job starts: Router reading the chat
3. the Router finds two parts: Both Experts answering
4. an Expert's answer is checked: One Expert still answering
5. 30 seconds pass: Both parts checked, past the deadline
6. code decides what to send: Team has the chat after a Fixed reply

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, NeverForgotten, FlagWinsOverParts, ComposerOnlyOnTwoPasses, FixedReplyMeansTeam, OneHandoff, NoTagsOnFlag, NoFlagLost, NoDeadlock
