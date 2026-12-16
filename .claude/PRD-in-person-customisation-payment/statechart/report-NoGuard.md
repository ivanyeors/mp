# InPersonPay

TLC reached 469 states and 1181 steps. The chart draws 17 states and 47 arrows.
The chart does not draw 502 steps that stay in one chart state.

## NoHoldWithItsOrder breaks
The shortest path has 5 steps:
0. Draft
1. Staff press Pay or Pay in-store: Saved, payable
2. a card hold checkout is started: Saved, card hold started
3. the card hold attaches: Saved, card held
4. its Order is made: Saved, card held, an Order being made
5. the Order takes the customisation, or is removed if another press won: Awaiting payment, being checked (Order unpaid)

## Rules that hold
SettledOnce, OnePaidOrder, CancelledFreesResult, CapturedOnlyWhenPaid, StockTakenOnce, NoDeadlock
