# In-store collection: one tap to say the customer has it

Owner, 2026-12-17. Staff take payment at the studio by Payment link or QR (built, PRD
`in-person-customisation-payment`). What is missing is an easy way to say the customer has
collected the Order, so its `delivered_at` clocks start (points, returns, aftercare, review
request, partner commission release).

## Problem

- A paid Self-collect Order's page offers only **Mark as shipped**, which demands a tracking
  number and sends a shipping email. Neither applies when the customer walks out with it.
- The Status dropdown can set Delivered, but it is not where Staff look and it writes nothing to
  the Order's timeline.
- A Staff-device customisation with Self-collect is marked delivered at payment only when the
  stock count says the build is in stock (`lib/staff-orders/from-result.ts`, ADR 0066). A wrong
  or short count leaves a handed-over Order at Confirmed (Order #MP-20261216-0027).

## Design

1. **Mark as collected** on the Order page, for a paid Self-collect Order that is not yet
   delivered or cancelled. It replaces Mark as shipped on those Orders. One tap and a confirm:
   no tracking number, no email. It sets `status = delivered` and `delivered_at = now`, takes
   stock if it was not yet taken, and writes an `order_collected` timeline event:
   "Collected by the customer at {studio name}." Courier Orders keep Mark as shipped unchanged.
2. **In store, stock can go negative.** The stock condition leaves the handover rule:
   `hand_over_on_payment` is true for a Self-collect Order of a Staff-device customisation that
   is not a Pre-order. Paying it marks it delivered at the paid time whatever the count says.
   Stock is still taken at payment and may go below zero (nothing forbids it today).
3. A Self-collect **Pre-order** is unchanged: confirmed at payment, and marked delivered with
   Mark as collected when the customer comes for it. No Pre-order is paid in store today.

## Out of scope

- The "back in stock" email: it already runs daily (`results-sla` cron) for unpaid Pre-orders.
- A formal "in-store payment" flag. Self-collect is the only test.
- A timeline event for the Status dropdown.

## Terms

Self-collect, Staff order, Payment link, Pre-order, Result: as in `CONTEXT.md`. Never "pickup".
