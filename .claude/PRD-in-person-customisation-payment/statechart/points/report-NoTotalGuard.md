# PayPagePoints

TLC reached more states than the chart budget of 500, so the chart draws only the bug paths: 3 states and 4 arrows.

## SettledAtTheTotal breaks
The shortest path has 5 steps:
0. Unpaid, awaiting payment, no points
1. the customer presses Use points: Unpaid, awaiting payment, no points
2. the open Stripe page is closed: Unpaid, awaiting payment, no points
3. Staff open Mark as paid: Unpaid, awaiting payment, no points
4. the customer applies points: Unpaid, awaiting payment, points on
5. Staff mark it paid: Paid at the full total

## NoStaleCheckoutPaid breaks
The shortest path has 7 steps:
0. Unpaid, awaiting payment, no points
1. the customer presses Use points: Unpaid, awaiting payment, no points
2. the open Stripe page is closed: Unpaid, awaiting payment, no points
3. the customer presses Pay: Unpaid, awaiting payment, no points
4. the customer applies points: Unpaid, awaiting payment, points on
5. a Stripe page is made or reused: Unpaid, awaiting payment, points on
6. the Stripe page is kept on the Order, or closed: Unpaid, awaiting payment, points on
7. the customer pays on Stripe: Unpaid, awaiting payment, points on

## Rules not checked
NoDoubleSpend, NoDoubleRelease, PaidDiscountKeepsPoints, SettledOnce, NoStrayMoney, NoDeadlock
After the first break, each TLC run stops at 100,000 distinct states. A run reached that bound before it checked these rules in every state.
