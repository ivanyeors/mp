# PayPagePoints

TLC reached more states than the chart budget of 500, so the chart draws only the bug paths: 3 states and 5 arrows.

## NoStaleCheckoutPaid breaks
The shortest path has 12 steps:
0. Unpaid, awaiting payment, no points
1. the customer presses Pay: Unpaid, awaiting payment, no points
2. a Stripe page is made or reused: Unpaid, awaiting payment, no points
3. the Stripe page is kept on the Order, or closed: Unpaid, awaiting payment, no points
4. the customer presses Pay: Unpaid, awaiting payment, no points
5. a payment fails: Unpaid, a payment failed, no points
6. a Stripe page is made or reused: Unpaid, a payment failed, no points
7. the Stripe page is kept on the Order, or closed: Unpaid, a payment failed, no points
8. the customer presses Use points: Unpaid, a payment failed, no points
9. the customer pays by a delayed method (processing): Unpaid, a payment failed, no points
10. the open Stripe page is closed: Unpaid, a payment failed, no points
11. the customer applies points: Unpaid, a payment failed, points on
12. the delayed payment succeeds: Unpaid, a payment failed, points on

## Rules not checked
NoDoubleSpend, NoDoubleRelease, SettledAtTheTotal, PaidDiscountKeepsPoints, SettledOnce, NoStrayMoney, NoDeadlock
After the first break, each TLC run stops at 100,000 distinct states. A run reached that bound before it checked these rules in every state.
