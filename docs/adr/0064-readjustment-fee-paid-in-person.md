# The re-adjustment fee is paid in person at the visit, never online

Status: Accepted (PRD `readjustment-fee-in-person`, 2026-12-15)

Narrows ADR 0024 (*Decisions*: "A paid re-adjustment is a pending **Order** with one service line,
settled by the same `checkout.session.completed` branch"; *Consequences*: "A paid re-adjustment's
calendar event is created only after payment"). Amends PRD `service-fees-readjustment` slice 08.

Owner, 2026-12-15: "remove away paying for readjustment services", clarified the same day: a
**Re-adjustment** that is not a **Complimentary re-adjustment** still costs the Re-adjustment
**Service fee**, but the fee is asked for in person at the visit, after the **Customer** has
booked. The platform no longer takes it online, the customer is told so when they book, and
customers who already paid online keep their paid booking.

## Decisions

- **The fee stays, the online charge goes.** `service_prices.readjustment`, the complimentary rule
  (`evaluateReadjustment`), `readjustment_free_visits` and `readjustment_free_window_days` are
  unchanged. The fee is still set in **Costings** → Service fees; it is now the amount quoted to
  the customer at booking and collected by **Staff** at the visit.
- **One booking route.** `POST /api/readjustments/book` books every re-adjustment, free or not.
  `POST /api/readjustments/checkout` and `createReadjustmentCheckoutSession` are deleted. No new
  **Re-adjustment booking** is ever `awaiting_payment`, and none creates an **Order**. A booking
  with a fee is written `booked`, `complimentary = false`, `fee_amount` = the fee quoted at
  booking, `fee_order_id = null`.
- **Fee due is derived, not stored twice.** A booking has a fee due at the visit when
  `complimentary = false and fee_amount > 0 and fee_order_id is null`. No new column, no
  migration. A booking with a `fee_order_id` was paid online before this change.
- **A fee due is told, not hidden.** Every customer surface that shows a non-complimentary
  re-adjustment says the amount and that it is paid in person at the visit: the purchase picker
  badge, the booking summary, the submit button (it books, it does not pay), the confirmed page,
  the Google Calendar event the customer is invited to, and My bookings where it lists the visit.
  Wording: "paid in person at your visit" in sentences and "{fee} paid in store" on the short fee badges (owner, 2026-12-15), never "pay now", "pay online" or "pay and book".
- **Every dollar we take is still an Order (ADR 0024).** **Staff** collect the fee with a
  **Staff order** carrying one Re-adjustment service line (ADR 0048, ADR 0056). The booking is not
  linked to that Order.
- **Bookings paid online before this change are honoured.** The Stripe webhook's re-adjustment
  branch (`finalizeReadjustmentBooking`, `expireReadjustmentBooking`), the `needs_reschedule`
  state, the **Cancellation refund** (`lib/readjustment/refund.ts`), the visit-day warning on
  WhatsApp and the `readjustment.cancelled` and reschedule emails all stay, and act only on a
  booking with a `fee_order_id`. A Checkout Session opened before the release can still be paid
  for the 30 minutes it lives.
- **Measurement fees are untouched.**

## Considered options

- **Keep Stripe Checkout as an option beside paying in person** — rejected. The owner asked for
  the online charge to go. Two paths would keep the 30-minute slot hold, the `awaiting_payment`
  state, the expiry webhook and the cancellation refund live for every new booking, and the
  customer would face a choice the studio does not want to offer.
- **Set the re-adjustment fee to $0** — rejected. ADR 0024 already makes a $0 fee book every
  visit free with no **Order**, but the fee is still owed: a $0 fee would tell the customer the
  visit is free and leave **Staff** nothing to quote or collect. The fee stays in **Costings** as
  the amount the customer is told.
- **Link the Staff order to the booking (set `fee_order_id`)** — rejected. The **Cancellation
  refund** refunds the **Order** a booking's `fee_order_id` points at when it is cancelled; linking
  the in-person Staff order would let a cancel automatically refund money taken at the counter,
  and would make a fee collected in person read as "paid online before this change". The
  automatic refund must only ever refund a fee the customer paid online.

## Consequences

- ADR 0024 is narrowed: a re-adjustment fee is no longer a pending **Order** settled by Stripe
  Checkout. The rest of ADR 0024 stands, "Every dollar we take is an Order" included.
- Nothing records on the booking that the fee was collected; whether it was is read from the
  **Staff order**. Recording it on the booking is out of scope (PRD `readjustment-fee-in-person`).
- Cancelling a booking with a fee due refunds nothing, since nothing was paid.
- `.claude/rules/money.md` no longer lists `app/api/readjustments/checkout`.
- The paid-online code for old bookings is removed once no booking with a `fee_order_id` is
  `booked`, `awaiting_payment` or `needs_reschedule`; that removal is its own change.
