# ChatTwoPart

TLC reached 1,039 states, more than the chart budget of 500, so the chart draws only the bug paths: 7 states and 7 arrows.

## ComposerOnlyOnTwoPasses breaks
The shortest path has 6 steps:
0. AI waiting for the customer
1. the customer sends a message: Reply job queued
2. the reply job starts: Router reading the chat
3. the Router finds two parts: Both Experts answering
4. an Expert's answer is checked: One Expert still answering
5. an Expert's answer is checked: Both parts checked
6. code decides what to send: Composer merging the two answers

## FlagWinsOverParts breaks
The shortest path has 7 steps:
0. AI waiting for the customer
1. the customer sends a message: Reply job queued
2. the reply job starts: Router reading the chat
3. the Router finds two parts: Both Experts answering
4. an Expert's answer is checked: One Expert still answering
5. an Expert's answer is checked: Both parts checked
6. code decides what to send: Composer merging the two answers
7. the merged reply (or the two answers) is stored: AI waiting for the customer

## Rules that hold
NoAiReplyAfterTeam, OneReplyPerTurn, NeverForgotten, FixedReplyMeansTeam, NoRowAfterDeadline, OneHandoff, NoTagsOnFlag, NoFlagLost, NoDeadlock
