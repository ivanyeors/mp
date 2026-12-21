# A Staff order that comes to nothing skips Stripe and is confirmed when it is made

Status: Accepted (owner, 2026-12-21: "if the discount is 100%, the free items don't need to go
through Stripe"). Amends [ADR 0048](0048-staff-orders-paid-through-our-payment-link.md) (a Staff
order is paid through its Payment link) and [ADR 0056](0056-a-staff-order-can-be-marked-paid.md)
(how a Staff order is settled).

## Context

Staff can take dollars or a share off each line of a **Staff order**, and 100% makes a line free
(PR ivanyeors/mp#694). An order whose every line is free, handed over at a studio, came to S$0.00,
and `quoteStaffOrder` refused it: "Stripe can't take less than SGD 0.50". The minimum is Stripe's,
and it only matters when Stripe is asked for money. A free order asks Stripe for nothing.

## Decision

- **A total of S$0.00 is allowed.** `quoteStaffOrder` still refuses a total above nothing and
  below SGD 0.50, which Stripe cannot take; a total of nothing passes.
- **It is confirmed when it is made, whatever Payment says.** `POST /api/staff-orders` settles an
  order that comes to S$0.00 through `markStaffOrderPaid` with `{ kind: "free" }`, sends no
  payment link email and ignores any `paid` in the request. The Create order dialog hides the
  Payment choice for it and reads **Create free order**.
- **Settled by the same steps, with no money.** `markStaffOrderPaid` settles any S$0.00 Order as
  free, also from its Order page: `paid_at` is set, `payment_method = 'free'`,
  `payment_reference` stays empty, its stock is taken, its coupon counted, the Customer updated
  and the confirmation sent, as for any other settled Staff order. It writes **no** ledger row:
  nothing was charged, so `order_payments` has nothing to record and `amount_captured` stays 0.
  `{ kind: "free" }` on an Order with something to pay is refused.
- **Its payment link is never used.** The link row is still made, because it is what marks a
  Staff order. Opening a Checkout for an S$0.00 Order, or emailing its link, is refused without
  calling Stripe, so no payment reminder follows either. If confirming it fails at creation, the
  dialog says to press **Mark as paid** on the Order page, which settles it as free.
- **Cancelling it moves no money.** **Cancel order** on a free Order sets it `cancelled` with no
  refund, and undoes what settling it did, as a full refund does: its coupon use, the Customer's
  stats and any courier label. The Order page then offers **Restock** for what comes back, since
  its stock was taken when it was confirmed.

## Consequences

- A free Order is not a **Sale** (ADR 0056: a Sale is an Order with a charge in its ledger), so
  the Sales report does not count its units. Its stock still leaves through
  `inventory_transactions`, and the Orders dashboard, which counts every paid Order's margin,
  includes its cost as a loss.
- Nothing refunds a free Order: Refund and Record refund need money that was paid.
- A total between nothing and SGD 0.50 is still refused, even when Staff mark it paid outside
  Stripe; that needs its own decision.
- No migration: `orders.payment_method` is free text.
