# InPersonPay

TLC reached 213 states and 562 steps. The chart draws 14 states and 26 arrows.
The chart does not draw 255 steps that stay in one chart state.

## CancelledFreesResult breaks
The shortest path has 5 steps:
0. Draft
1. Staff press Pay or Pay in-store: Saved, payable
2. its Order is made: Saved, payable, an Order being made
3. the Order takes the customisation, or is removed if another press won: Awaiting payment, being checked (Order unpaid)
4. the Order is checked: its link is shown if still open, else the customisation is handed back: Awaiting payment (Order unpaid)
5. the Order is cancelled or its link expires: Awaiting payment (Order cancelled)

## Rules that hold
NoHoldWithItsOrder, SettledOnce, OnePaidOrder, CapturedOnlyWhenPaid, StockTakenOnce, NoDeadlock
