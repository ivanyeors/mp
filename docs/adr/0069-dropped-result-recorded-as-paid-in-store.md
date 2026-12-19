# A Dropped Result that reads Did not pay or Saved, not bought can be recorded as paid in store

Status: Proposed (owner decisions 2026-12-19; PRD `dropped-result-paid-in-store`). The decisions
are the owner's; the record waits for the owner to read it.

Amends ADR 0066 (Pay in-store is pressed at the review step of a Staff device), ADR 0056 (an Order
marked paid outside Stripe is dated when Staff mark it) and ADR 0067 (a **Dropped Result** leaves
*Dropped* when the customer continues or Staff press **Pay**).

## Context

A customer sometimes pays at the counter for a customisation the platform still holds as unpaid.
Staff press **Pay**, the customer pays the shop's printed PayNow QR or in cash, nobody presses *Mark
as paid*, and the link expires: the Order is cancelled and the Result reads *Did not pay*. Or Staff
press *Save without purchasing* and take the money anyway: *Saved, not bought*.

Nothing on Results turned such a Result into a paid Order: only the review step makes an Order from
a Result. Results could link it to a **Customer**, but it stayed unpaid. The Customer page shows
fittings, photos and the pillow only from a paid Order, so the customer who paid had none on file.

The owner (2026-12-19): "sometimes the staff might need a manual way to link the dropped results to
an order and link to the customer as well. so yes it will be recorded as sale, points give, etc".

## Decision

**Staff record the in-store payment of a Dropped Result whose every build reads *Did not pay* or
*Saved, not bought*. One press makes the Pay in-store Order (ADR 0066) and marks it paid (ADR 0056):
a real Sale.**

- **Which.** Only those two reasons. *Stopped at …*, *Left at the card step*, *Declined*, *Hold
  expired* and *Cancelled* are not offered. An **Assisted customisation** is offered too (owner,
  2026-12-19: "assisted should have the feature to allow staff to record as cash/ physical qr
  payment in store"). Staff judge whether its customer really dropped or paid at the counter, and
  once it is recorded the customer's card and finish pages no longer take a payment. Only *Did not
  pay* can apply to one: an Assisted Result is never *Saved, not bought*. The configurator's own
  **Pay in-store** still refuses an Assisted Result, and a Partner-assisted one keeps its card hold.
- **Where.** In *Link customer…*'s confirm step, a box *They paid in store: record a paid order*;
  ticked, the button reads *Link and record payment*. It links first, then records; a refused
  record leaves the link and says why. And *Record in-store payment…* in the row menu on Results
  and on the Customer page's Results, for a Result that already has an email or a Customer. It
  needs `results` and `orders`.
- **It is a sale like any other.** The ledger `charge`, a **Sale**, stock taken (it may go below
  zero, as at the counter), the **Discount code** counted, **Points** earned on the account, the
  Customer's totals, the Result *Done*. A **Paired build** is one Order. A **Pre-order** is
  confirmed and waits for *Mark as collected*.
- **Always Self-collect.** At one of our studios, the Result's own Location first: no shipping
  charge, no courier label, whatever delivery the Result held.
- **Dated at the Result.** A payment outside Stripe is dated at the Result's `created_at`, never
  later than now: the Order's `paid_at`, its ledger `charge`'s `occurred_at` and, when handed over,
  its `delivered_at`. The ledger row records that it was dated so and when Staff marked it. A
  Stripe payment keeps Stripe's own time, as on the Order page.
- **The receipt is optional.** *Don't email a receipt*, unticked by default: ticked, neither the
  order confirmation nor the payment receipt is sent, and the Order's timeline says so.
- **Priced now** from **Costings**, with the discount the Result saved. Nobody types an amount (ADR
  0001). The popup sends back the total it showed; if Costings changed since, nothing is made and
  Staff open it again to see the new price. A Stripe payment is checked against that total before
  the Order is made.
- **Both builds or neither.** Every build of a **Paired build** that has not ended must read *Did
  not pay* or *Saved, not bought*, the same pair the Results list shows. A build that has ended
  (declined, expired, cancelled) is left out, and the other is recorded on its own.
- **Out of the archive.** An archived Result comes out of the archive and shows under *Done*: the
  database does that for any Result whose status or Order changes (`unarchive_moved_result`).
- **No new state.** If marking it paid fails after the Order is made, it is an ordinary unpaid Pay
  in-store Order: the Result is in *To do* and Staff finish it on the Order page, which the error
  names. Two presses at once make one Order, by the claim Pay already relies on.

## Consequences

- The Sale lands in the week or month the customisation was made, which may be a period already
  reported, and the Order's `paid_at` can be earlier than its `created_at`.
- Points follow that date: a Result made before Points went live earns none, and one more than 30
  days old has its Points usable at the next daily run. A partner's held commission starts its hold
  from that date.
- The total is today's Costings price, which may not match what the customer paid if Costings
  changed since.
- A *Did not pay* Result keeps its cancelled Order; the paid one has a new order number.
- The receipt goes to the Order's email, the linked account's.
