# PayPagePoints

TLC reached more states than the chart budget of 500, so the chart draws only the bug paths: 5 states and 6 arrows.

## PaidDiscountKeepsPoints breaks
The shortest path has 9 steps:
0. Unpaid, awaiting payment, no points
1. the customer presses Use points: Unpaid, awaiting payment, no points
2. the open Stripe page is closed: Unpaid, awaiting payment, no points
3. the customer applies points: Unpaid, awaiting payment, points on
4. the customer presses Pay: Unpaid, awaiting payment, points on
5. a Stripe page is made or reused: Unpaid, awaiting payment, points on
6. the Stripe page is kept on the Order, or closed: Unpaid, awaiting payment, points on
7. the link expires: Unpaid, link expired, points on
8. the points are returned: Unpaid, link expired, points back, still discounted
9. the customer pays on Stripe: Paid at the lower total

## Rules not checked
NoDoubleSpend, NoDoubleRelease, SettledAtTheTotal, NoStaleCheckoutPaid, SettledOnce, NoStrayMoney, NoDeadlock
After the first break, each TLC run stops at 100,000 distinct states. A run reached that bound before it checked these rules in every state.
