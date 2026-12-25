# 0080: Staff use a customer's points on an order they make

Status: accepted (owner, 2026-12-25: "we are missing a points deduct feature where we can use points
as well when creating an order"). Amends [ADR 0030](0030-loyalty-points.md) (decision 4 and rule (h):
only the signed-in Customer spends), [ADR 0048](0048-staff-orders-paid-through-our-payment-link.md)
(no points on a **Staff order**) and the scope of
[ADR 0066](0066-in-person-customisation-paid-at-the-counter.md).

## Context

A customer at the counter with a balance could spend it only by buying online themselves. Staff
making them an order could take off a discount code or part of a line, but not points. The way
round it was to remove points by hand and discount a line by the same amount, which leaves two
records nothing ties together and gives nothing back if the order is cancelled.

## Decision

**The Create order dialog takes points. Staff ask for a number; the server checks it, prices it and
holds it when the order is made.**

- **The shop's rules, unchanged.** 100 points = S$1, in S$1 steps, from `points_min_redeem`, up to
  `points_max_share` of the products after line discounts and any **Discount code**. **Service
  fee** lines and shipping are left out. Never a partner, never while points are off.
- **A pillow or bolster built to order counts only once the in-person notice has run its 30 days**
  (`points_in_person_notice_at`), the day the published terms say points may be used on a custom
  pillow. Until then a code's money is counted against the other products first, the smaller cap.
- **Held by `reserve_points`, as at shop checkout.** It is the last step that can refuse, after the
  Order, its lines and its link are written, and it reads the balance under the per-Customer lock.
  Refused: the Order is deleted. Its answer lost: the spend may exist, so the Order is cancelled,
  which gives the points back. No migration.
- **Whichever way it is paid**, by the link or *Already paid*. This differs from **Pay in-store**,
  which still takes none.
- **Staff act for the customer, who is not signed in.** The permission is the one that makes the
  order (`orders-edit`), which can already take 100% off a line. The timeline and the Audit Log
  keep who used how many, and the customer sees them on the payment page, in the emails, on the
  **Invoice** and in their account.
- **Given back when the order is cancelled or its link expires unpaid**, by the path ADR 0066
  built. They cannot be taken off alone, by Staff or on the pay page: cancel and make a new order.
- **An Order is paid at its lower total only while its points are held**: a `spend` in the ledger
  with no `spend_release` (`pointsAreHeld`). Re-opening a cancelled Order, *Mark as paid* and opening
  Checkout are refused otherwise, and the webhook flags the Order. The re-open check was only on an
  Order carrying a **Result**, and all of them asked only whether points had been returned, which
  missed an Order whose points were never taken because `reserve_points` could not be reached.

## Consequences

- `reserve_points` checks the cap with Service fee lines counted in, so it is looser than the
  server's own check just before it. The server's is the one that holds that rule.
- The points terms do not yet say that Staff can use points for a customer who asks.
