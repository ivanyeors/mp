# An in-person customisation is paid in full at the counter, with no hold and no Accept

Status: Accepted (owner, 2026-12-16; PRD `in-person-customisation-payment`).

*Amended by [ADR 0067](0067-results-end-at-payment.md) (2026-12-17): the Result no longer shows *Awaiting payment*. While its Payment link is unpaid it is in *Waiting on customer*; while a **Pay in-store** Order waits for *Mark as paid* it is in *To do*; once paid it is *Done*, and an unpaid Order cancelled or expired makes it *Dropped*.*

*Amended by [ADR 0069](0069-dropped-result-recorded-as-paid-in-store.md) (2026-12-19): a **Dropped Result** that reads *Did not pay*, *Saved, not bought*, *Left at the card step* or *Hold expired* with no card hold can be recorded as paid in store from Results, which makes this Pay in-store Order, always Self-collect, and marks it paid in one press. Pay in-store also no longer carries a Paired build's build that has ended (declined, expired, cancelled) into the Order; it used to refuse such a pair as holding a card hold. Since 2026-12-20 any Dropped Result with no live card hold qualifies, Cancelled and Declined included (ADR 0069 amendment); the review step's own Pay in-store still refuses an ended Result.*

*Amended 2026-12-17 (owner: "in store, stock can go negative"; PRD `in-store-collection`): making the Order no longer checks the stock count. A Self-collect Order is handed over at payment unless its **Result** was saved as a **Pre-order**, which the count still decides when the Result is saved (a chosen cover or case at zero or below, or a build the stock cannot make). A Pre-order is marked delivered with *Mark as collected* on the Order page. See the Self-collect decision below.*

*Amended by [ADR 0080](0080-staff-use-a-customers-points-on-a-staff-order.md) (2026-12-25): Staff may also use a Customer's points on a **Staff order** they make on the Create order dialog. This Order's own rules are unchanged.*

Amends ADR 0002 (who gets an **Authorization hold**), ADR 0056 (*Still not possible*: marking a
**Result** paid), ADR 0057 (a Staff order build has no `result_id`), and ADR 0030 and ADR 0048 (no
points on a customisation or a **Staff order**). Makes an exception to the rule that a **Result**
becomes an **Order** only after payment.

## Context

When **Staff** customise with a customer in the shop (**Staff assist mode**), the review step
took the same **Authorization hold** an online customer gets. The card was typed into the Staff
device (*Proceed*), or the customer opened a QR on their own phone (*Send to customer's phone*,
"Nothing is charged today"); either way the card was held, the **Result** waited, the customer
was emailed, opened their status page and pressed Accept, and only then was the card charged and
the **Order** made.

The hold protects an online customer who pays before the team has designed their pillow (ADR
0002). In the shop the customer watched the build and agreed the price, so the hold and the
Accept only delay the sale. The shop also takes payment by its printed PayNow QR, which pays
straight into the company bank account and is not a Stripe QR, so the platform cannot see it.

The owner decided (2026-12-16): the hold is for a customer buying alone online. A Staff-device
customisation is paid in full at the counter, and Staff choosing how it is paid is the
acceptance.

## Decision

**On a Staff device the review step offers two ways to pay, Pay and Pay in-store. Both make the
same thing: an unpaid Order carrying the Result's build, settled by the Staff order machinery
(ADR 0048, 0056). No card is typed into the Staff device and no hold is taken.**

| Button | What happens |
|---|---|
| **Pay** (primary; the old *Proceed*, renamed) | Replaces *Send to customer's phone* and shows its pop-up: a QR and the Order's **Payment link**, also emailed as the **Payment request**. The customer pays the full price on their own phone through Stripe (card, Apple Pay, Google Pay, PayNow). Their phone then shows the pay page's paid state: payment confirmed, the order number, and that the **Invoice** was emailed. The Staff device shows *Waiting for payment* and changes to *Paid* by itself. |
| **Pay in-store** | For the shop's printed QR. The Order is made with no link and Staff are taken to its Order page. Staff check the money has arrived, then press **Mark as paid** (outside Stripe, ADR 0056). Nothing is settled, deducted or emailed before that press. |

- **The Order carries the Result.** The fillings, cover and case Staff set on the configurator
  become the Order line's build snapshot (ADR 0057, 0058), and the Order keeps `result_id`, so
  the measurements, photos and **Sleeper** stay attached. A **Paired build** is one Order with
  two build lines and one payment.
- **The price is the Result's Costings price**: add-ons, **Service fee** lines, a **Discount
  code** and shipping included. Staff never type it (ADR 0001).
- **Only one button.** Once either is pressed the Order exists and the review step is closed. To
  change how it is paid, Staff use the Order page, where the link and the mark already cannot
  both settle it (ADR 0056).
- **The Result shows *Awaiting payment*** with a link to its Order. If the Order is cancelled or
  its link expires unpaid, the Result is payable again.
- **Nothing a sale does is skipped, whichever button.** On a link payment or on *Mark as paid*
  alike: the Discount code is applied and counted, points are earned, stock is taken, the
  **Customer** is updated, and the confirmation email is sent with the Invoice.
- **Two ways to get it, Self-collect by default (owner, 2026-12-16).** *Self-collect*: the
  customer takes it at the counter; no address and no shipping charge, stored as the existing
  **Self-collect** address at the studio (so the Order page, the emails, Singapore as its
  country and the skipped label all work as for any Self-collect Order). *Ship to an address*:
  as today. One choice for both builds of a Paired build. When the Order is made it records
  whether it is handed over at payment (`orders.hand_over_on_payment`): Self-collect and not a
  **Pre-order**. Paying such an Order marks it delivered at the paid time, so its points start
  their 30 days at once, and no label is made. A Self-collect **Pre-order** is confirmed at
  payment and marked delivered from the Order page when collected. A shipped one goes to normal
  fulfilment. Stock is taken at payment in every case, and short stock never stops the Order
  being made. *Amended 2026-12-17 (owner: "in store, stock can go negative"):* making the
  Order no longer also checks that the build is in stock. The customer is at the counter with
  the pillow, so a wrong or short count must not leave a handed-over Order at Confirmed (Order
  #MP-20261216-0027). Whether the Result is a **Pre-order** is still set from the count when it
  is saved (`lib/configurator/pre-order-trigger.ts`: a chosen cover or case at zero or below,
  or a build the stock cannot make), and such an Order is marked delivered with *Mark as
  collected* on the Order page. Stock is still taken at payment and may go below zero.
- **The buyer is the email typed in the customisation, never the device's login.** A Staff
  member may be the buyer only by typing their own email. The review step shows the email for
  the customer to check before *Pay* is pressed.
- **Points may be spent on an in-person Order, on the pay page, after sign-in.** This reverses
  "no points on a customisation or a Staff order" (ADR 0030 decision 4, ADR 0048) for these
  Orders only:
  - *Sign in to use your points* shows only when the Order's Customer could spend some (a
    balance at or above the minimum, or a **Migrated customer** who has not claimed yet).
    *Skip and pay* is always there: sign-in never blocks payment.
  - Only the Order's own Customer may spend (`mayUseAccountValue`). Another account is told the
    points belong to a different email and may pay without them.
  - The shop checkout's rules apply: 100 points = S$1, 500 minimum, at most 50% of the
    products' price after a Discount code, never shipping, at least S$1 paid. Service lines are
    left out of the cap.
  - Applying points reprices the Order's discount, tax and total, expires an open Checkout, and
    the Staff device's pop-up shows the new total. Points are reserved when applied and returned
    if the Order is cancelled or its link expires; the 48-hour stale-reservation sweep skips an
    Order whose Payment link is still live.
  - **Pay in-store takes no points**: there is no page on the customer's phone to sign in on.
  - Online customisations (the hold) still take no points.
- **An Invoice for every paid Order.** A PDF (`@react-pdf/renderer`): Mpillow header, invoice
  number (the order number), date, Customer, lines, Discount code, points used, shipping, total,
  how it was paid. Not a tax invoice while GST registration is off. Attached to the payment
  receipt email, viewable from the paid pay page, and sent again by Staff with *Send invoice*
  from the Customer detail page.
- **Permission to mark paid: `orders`**, as on any Staff order.
- **The exception, and its scope.** This Order exists before it is paid, against the rule that a
  Result becomes an Order only after payment. It applies to Staff-device customisations only.
  Unpaid Orders are already left out of **Sales** and stock.
- **Unchanged:** online customers (hold, assignment, Accept, capture); **Partner-assisted
  customisation** (keeps its hold, owner: "Hold. No changes"); **Assisted customisation** by
  **Assist link**; *Save without purchasing*.

## Considered options

- **Keep the hold, and let Staff press Accept for the customer.** Rejected: it still takes a
  card on the Staff device or a second step on the customer's phone, and a hold is an
  authorisation the customer did not need, since they agreed the build in the room.
- **Charge the card on the Staff device in one step.** Rejected: the owner wants no card typed
  into the Staff device; the customer pays on their own phone, or by the shop's QR.
- **Mark a Result paid directly, with no Order until paid.** Rejected: it would need a second
  copy of *Mark as paid*, the one-settlement guard, expiry and the Payment link for Results. The
  Staff order machinery already has all of them (ADR 0056); the Order carries the Result instead.
- **A card reader at the counter.** Not now: PRD `in-store-counter-payments` stays in the
  backlog (owner, 2026-12-16).

## Consequences

- A Result's Order and a Staff order were written by different code. The new path must run every
  step `accept` runs (Sleepers, handover delivered stamp, discount count, paired lines, points),
  each with a test (slice 02).
- Results gain an *Awaiting payment* state tied to an Order; a cancelled or expired Order makes
  the Result payable again (statechart in slice 02).
- Staff can mark a customisation paid without the customer having paid. The control is the one
  the owner accepted for Staff orders: the Audit Log with who and how.
- A payment marked paid outside Stripe is refunded by hand and recorded, as ADR 0056 says.
- The customer terms ("Points can't be used on custom pillows") change, with the 30 days' notice
  the terms promise.
