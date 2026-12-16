# InPersonPay

TLC reached 1,383 states, more than the chart budget of 500, so the chart draws only the bug paths: 9 states and 11 arrows.

## CancelledFreesResult breaks
The shortest path has 5 steps:
0. Draft
1. Staff press Pay or Pay in-store: Saved, payable
2. its Order is made: Saved, payable, an Order being made
3. the Order takes the customisation, or is removed if another press won: Awaiting payment, being checked (Order unpaid)
4. the Order is checked: its link is shown if still open, else the customisation is handed back: Awaiting payment (Order unpaid)
5. Staff set the unpaid Order to confirmed by hand: Awaiting payment (Order set confirmed by hand, unpaid)

## StockTakenOnce breaks
The shortest path has 6 steps:
0. Draft
1. Staff press Pay or Pay in-store: Saved, payable
2. its Order is made: Saved, payable, an Order being made
3. Staff set the unpaid Order to confirmed by hand: Saved, payable, an Order being made
4. Staff press Pay or Pay in-store: Saved, payable, an Order being made
5. its Order is made: Saved, payable, an Order being made
6. Staff set the unpaid Order to confirmed by hand: Saved, payable, an Order being made

## OnePaidOrder breaks
The shortest path has 10 steps:
0. Draft
1. Staff press Pay or Pay in-store: Saved, payable
2. its Order is made: Saved, payable, an Order being made
3. the Order takes the customisation, or is removed if another press won: Awaiting payment, being checked (Order unpaid)
4. the Order is checked: its link is shown if still open, else the customisation is handed back: Awaiting payment (Order unpaid)
5. the Order is cancelled or its link expires: Saved, payable
6. Staff re-open the cancelled Order: Saved, payable
7. the customer pays the link: Saved, payable
8. a card hold checkout is started: Saved, card hold started
9. the card hold attaches: Saved, card held
10. the customer accepts: Paid by Accept

## Rules that hold
NoHoldWithItsOrder, SettledOnce, CapturedOnlyWhenPaid, NoDeadlock
