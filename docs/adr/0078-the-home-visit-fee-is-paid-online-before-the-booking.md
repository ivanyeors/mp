# The home visit fee is paid online, before the booking

Status: Accepted (owner, 2026-12-24)

Amends ADR 0077, which had the home visit fee paid in person and never charged online. ADR 0064 stays
as it is: a **Re-adjustment** fee is still paid in person.

Owner, 2026-12-24: "only for in-house appt, customer must pay first, it should appear in the order
page". "In-house" here is the **Home visit**, at the customer's house.

## Decisions

- **Pay first, then booked.** When the Home visit fee in **Costings** is above $0, booking a **Home
  visit** takes the customer to Stripe Checkout to pay it. The visit is a booking only once the fee is
  paid. At $0 nothing changes: the visit is booked at once and no **Order** is made.
- **The payment is an Order.** Booking makes a pending **Order** with one **Service fee** line
  (`service_key = 'home_visit'`), for the customer found or made by the booking's email. It shows on
  the Orders page like any other: pending, then confirmed when paid, or cancelled when the payment
  page closes unpaid. The Stripe webhook confirms it, writes the ledger and sends the receipt through
  the same branch as a shop order. Its `shipping_address` holds the customer's name and the words
  "Home visit", never the home address.
- **The calendar event is the hold.** No table and no migration. While the customer pays, the time is
  a Google Calendar event like a booked visit, with `mpPay = "awaiting"`, `mpPayBy` (the moment the
  hold runs out) and `mpOrder` (the Order's id), a summary that starts "Awaiting payment:", and no
  guest, so no invite is sent. Being a real home visit event, it already keeps its travel time, its
  studio seats and its place in the daily limit. This also keeps ADR 0077's rule that the address is
  only on the event: the address is never copied to a table, to Stripe or to the Order.
- **A hold lasts as long as the payment page.** The Checkout Session lives 31 minutes (Stripe's
  shortest is 30) and the hold 5 minutes more. After `mpPayBy` the event no longer counts for
  availability and is hidden from the Admin Panel calendar. It is removed when Stripe says the session
  expired, when the customer goes back from the payment page (which also closes the session and
  cancels the Order), or by the daily appointments job once it has been lapsed for an hour. An unpaid
  hold is nobody's booking: it gets no reminder and is not in the customer's Bookings, so it cannot be
  moved or cancelled from there.
- **Paid means confirmed.** On the paid webhook, after the Order is confirmed, the hold is patched
  into the booking: the prefix is dropped, the customer is added as the guest (Google sends the
  invite), `mpPay` becomes `"paid"`, the note says the fee was paid and gives the Order number, and
  the reminder, WhatsApp confirmation and contact sync run as for any booking. If this step fails the
  webhook answers 500 and Stripe sends it again; the step is safe to repeat. Each confirmation checks
  that the calendar still has room for the visit, and flags the Order when it has not.
- **A failed fee read refuses the booking.** If the fee cannot be read, booking a home visit answers
  503 (`fee_unread`). It must never fall back to $0 and book a paid visit for free.
- **A cancelled paid visit goes to Staff.** Cancelling a paid home visit flags its Order as needing
  attention, with a timeline note and a Telegram message. Nothing is refunded by itself: **Staff**
  refund the fee from the Order when it should go back. Moving the visit keeps the fee.

## Considered options

- **A holds table, like the old paid Re-adjustment (`readjustment_bookings`)** — rejected. It would
  keep the home address in our database between booking and payment, which ADR 0077 forbids, need a
  migration applied to live by hand before the feature works at all, and repeat in SQL the travel,
  seat and daily-limit rules the calendar already applies to an event.
- **A Staff order with its 7-day Payment link** — rejected. A week-long link cannot hold a day that
  takes one visit, and an expired Staff order session leaves the Order payable by design.
- **Book first and chase the payment** — rejected: the owner asked for payment first, and a day that
  takes one visit should not be held by someone who has not paid.
- **Refund automatically on cancellation, as paid Re-adjustments did** — deferred. The refund rule for
  a home visit is the owner's to set; until then Staff decide each one.

## Consequences

- A paid home visit needs the `home_visit` row in `service_prices` (migration
  `20261224100000_home_visit_service_price.sql`): the fee line references it. Without the row the fee
  reads as $0 and visits are booked without payment, as before.
- A customer who abandons the payment page keeps the day for up to 36 minutes. Going back from the
  page frees it at once.
- An unpaid home visit that is never paid leaves a cancelled Order on the Orders page, as an
  abandoned shop checkout does.
- A payment that completes after its hold has run out is still booked. If the day was given to
  someone else in between, or two customers held the same day in the same moment (ADR 0013's
  last-writer-wins) and this one paid, both are on the calendar, the Order is flagged and Staff are
  told on Telegram to check and move one. If the hold was already removed, nothing can be booked (the
  address went with it): the Order is flagged and Staff contact the customer or refund.
- A cancelled paid visit reaches its Order through the reminder's cancel step. A visit Staff delete
  in Google Calendar is only noticed while WhatsApp reminders are on, as for any appointment; with
  them off, Staff refund from the Order themselves.
- A repeat of Stripe's paid notice at the same moment can send the WhatsApp confirmation twice. No
  money moves twice: the Order is confirmed once.
- Checkout is Stripe's hosted page, not the on-page checkout of ADR 0053: one fixed fee, no cart.
- The measurement fee and the pillow are still paid at the visit, as in the studio.

## Deferred

An automatic refund rule for cancellations, taking the fee for a home visit Staff book by hand, and
charging more than the one fee (a deposit on the pillow) at booking.
