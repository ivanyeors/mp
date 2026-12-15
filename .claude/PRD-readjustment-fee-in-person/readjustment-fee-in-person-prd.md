# PRD: The re-adjustment fee is paid in person, never online

Status: In build (2026-12-15)
Source: Owner, 2026-12-15: "remove away paying for readjustment services". Clarified the same day:
a re-adjustment that is not complimentary still costs the Re-adjustment **Service** fee, but the
fee is asked for **in person at the visit, after the customer has booked**. The platform no longer
takes it online. The customer must be shown that when they book. Customers who already paid
online keep their paid booking.
Amends: PRD `service-fees-readjustment` (slice 08, the paid path) and ADR 0024.
ADR: `docs/adr/0064-readjustment-fee-paid-in-person.md` (slice 01).

## What changes

| | Before | After |
| --- | --- | --- |
| Complimentary re-adjustment | booked free | unchanged |
| Any other re-adjustment (Basic, Premium outside the rule, "not listed") | pay the fee by Stripe Checkout, slot held 30 min, booked by the webhook | **booked at once, no payment**; the fee is shown as due in person at the visit |
| `readjustment_bookings` row for a fee visit | `awaiting_payment` → `booked`, `fee_order_id` set | `booked`, `complimentary = false`, `fee_amount = fee quoted at booking`, `fee_order_id = null` |
| Taking the fee | Stripe Checkout, online | **Staff**, at the visit, with a **Staff order** carrying one Re-adjustment service line (already built: PRD `staff-orders-payment-links`) |
| Cancelling | paid booking is refunded automatically | nothing was paid, so nothing is refunded; only a booking that has a `fee_order_id` (paid online before this change) is still refunded |

## Decisions

- **The fee stays, the online charge goes.** `service_prices.readjustment`, the complimentary rule
  (`evaluateReadjustment`), `readjustment_free_visits` and `readjustment_free_window_days` are
  unchanged. The fee is still set in Costings → Service fees; it is now the amount quoted to the
  customer and collected by Staff.
- **One booking route.** `POST /api/readjustments/book` books every re-adjustment.
  `POST /api/readjustments/checkout` and `createReadjustmentCheckoutSession` are deleted. No new
  re-adjustment booking is ever `awaiting_payment` and none creates an **Order**.
- **A fee due is told, not hidden.** Every customer surface that shows a non-complimentary
  re-adjustment says the amount and that it is paid in person at the visit: the purchase picker
  badge, the booking summary, the submit button (it books, it does not pay), the confirmed page,
  the Google Calendar event the customer is invited to, and My bookings where it lists the visit.
  Wording rule: "paid in person at your visit", never "pay now", "pay online" or "pay and book".
- **Fee due is derived, not stored twice.** A booking has a fee due at the visit when
  `complimentary = false and fee_amount > 0 and fee_order_id is null`. No new column, no
  migration. A booking with `fee_order_id` was paid online before this change.
- **Every dollar we take is still an Order (ADR 0024).** Staff collect the fee with a Staff order.
  The booking is not linked to that order: linking it would feed the automatic cancellation
  refund, which must only ever refund a fee the customer paid online.
- **Bookings paid online before this change are honoured.** The Stripe webhook's re-adjustment
  branch (`finalizeReadjustmentBooking`, `expireReadjustmentBooking`), the `needs_reschedule`
  state, the cancellation refund (`lib/readjustment/refund.ts`), the visit-day warning on WhatsApp
  and the `readjustment.cancelled` / reschedule emails all stay, and act only on a booking with a
  `fee_order_id`. A Checkout Session opened before the release can still be paid for 30 minutes.
- **Measurement fees are untouched.**

## Out of scope

- A new way to take money at the visit, or recording on the booking that the fee was collected.
- Removing the paid-online code for old bookings. It goes once no booking with a `fee_order_id`
  is `booked`, `awaiting_payment` or `needs_reschedule`.
- Changing the complimentary rule or the fee.

## Slices

See `issues/README.md`.
