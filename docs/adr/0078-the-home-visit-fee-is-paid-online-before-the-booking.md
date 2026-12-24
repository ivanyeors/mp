# The home visit fee is paid online, before the booking

Status: Accepted (owner, 2026-12-24)

Amends ADR 0077, which had the home visit fee paid in person and never charged online. ADR 0064 stays
as it is: a **Re-adjustment** fee is still paid in person.

Owner, 2026-12-24: "only for in-house appt, customer must pay first, it should appear in the order
page". "In-house" here is the **Home visit**, at the customer's house.

Owner, later on 2026-12-24: show a countdown and "keep the timer to 15mins"; "if user exits page, and
is not 15mins yet, just cancel the hold"; store the customer "only if payment goes through"; "no
refunds". The decisions below are as amended by that.

## Decisions

- **Pay first, then booked.** When the Home visit fee in **Costings** is above $0, booking a **Home
  visit** opens a payment step in the booking form itself (ADR 0053's on-page checkout: a Checkout
  Session with `ui_mode: "elements"`). The visit is a booking only once the fee is paid. At $0 nothing
  changes: the visit is booked at once and no **Order** is made.
- **15 minutes to pay, counted down on the page.** The payment step shows the time left. At zero the
  page releases the time (closes the Session, cancels the Order, removes the hold) and asks the
  customer to book again. Stripe cannot end a Session sooner than 30 minutes, so the limit is ours: the
  page, and a hold that stops counting 2 minutes after it.
- **Leaving releases the time.** Closing the booking panel, leaving or closing the page (`pagehide`),
  or pressing *Change details* releases it at once. Not while a payment is being confirmed: a bank's
  own page or app may open then, and releasing would cancel a payment in progress.
- **The payment is an Order.** Booking makes a pending **Order** with one **Service fee** line
  (`service_key = 'home_visit'`) and no **Customer**. It shows on
  the Orders page like any other: pending, then confirmed when paid, or cancelled when the payment
  step closes unpaid. The Stripe webhook confirms it, writes the ledger and sends the receipt through
  the same branch as a shop order. Its `shipping_address` holds the customer's name and the words
  "Home visit", never the home address.
- **The calendar event is the hold.** No table and no migration. While the customer pays, the time is
  a Google Calendar event like a booked visit, with `mpPay = "awaiting"`, `mpPayBy` (the moment the
  hold runs out) and `mpOrder` (the Order's id), a summary that starts "Awaiting payment:", and no
  guest, so no invite is sent. Being a real home visit event, it already keeps its travel time, its
  studio seats and its place in the daily limit. This also keeps ADR 0077's rule that the address is
  only on the event: the address is never copied to a table, to Stripe or to the Order.
- **The Customer is made when the fee is paid.** Nothing about the person is written to `customers`
  before then, and the marketing tick is carried on the Session and recorded only then. The paid
  webhook finds or makes the **Customer** by the booking's email (name and mobile from the booking)
  and puts the Order under it. An unpaid booking leaves a cancelled Order holding the name, email and
  mobile typed, and no Customer.
- **A hold lasts 17 minutes** (the 15 to pay and 2 more). After `mpPayBy` the event no longer counts
  for availability and is hidden from the Admin Panel calendar. It is removed when the page releases
  it, when Stripe says the session expired, or by the daily appointments job once it has been lapsed
  for an hour. An unpaid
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
- **No refunds.** The Home visit fee is not refunded when the visit is cancelled, by the customer or
  by Staff. The customer is told so before paying (booking summary, payment step, the service page,
  its FAQ, the chat). Cancelling writes a note on the Order's timeline and asks nothing of Staff.
  Moving the visit keeps the fee. The Order page's refund button is still there for the case Staff
  decide by hand.
- **Stripe's hosted page is the fallback.** When the page cannot take the payment (no publishable key
  for this mode, or Stripe.js did not load), the customer pays on Stripe's page as first built: no
  countdown, the Session's 31 minutes, a hold 2 minutes longer, and the page's back link releases.

## Considered options

- **A holds table, like the old paid Re-adjustment (`readjustment_bookings`)** — rejected. It would
  keep the home address in our database between booking and payment, which ADR 0077 forbids, need a
  migration applied to live by hand before the feature works at all, and repeat in SQL the travel,
  seat and daily-limit rules the calendar already applies to an event.
- **A Staff order with its 7-day Payment link** — rejected. A week-long link cannot hold a day that
  takes one visit, and an expired Staff order session leaves the Order payable by design.
- **Book first and chase the payment** — rejected: the owner asked for payment first, and a day that
  takes one visit should not be held by someone who has not paid.
- **Refund automatically on cancellation, as paid Re-adjustments did** — rejected by the owner: no
  refunds.
- **Release the time whenever the tab is hidden** — rejected. A customer paying by PayNow switches to
  their bank's app to pay; that hides the tab and must not cancel the hold.
- **Make the Customer at booking** — rejected by the owner: only once the payment goes through.

## Consequences

- A paid home visit needs the `home_visit` row in `service_prices` (migration
  `20261224100000_home_visit_service_price.sql`): the fee line references it. Without the row the fee
  reads as $0 and visits are booked without payment, as before.
- A customer who leaves the payment step frees the day at once. One whose browser never tells us
  (it crashed, or lost its connection) keeps it for 17 minutes. On Stripe's hosted page it is 33.
- A customer who comes back to the page after leaving finds the form again, not the payment step,
  and picks a time again. A home visit may be tried 6 times a day per email and mobile (a studio
  booking 3), since running out of time and going back each cost a try.
- When going back cannot release the time (Stripe or Google is unreachable), the customer stays on
  the payment step and is told to try again. At zero the page says the time ran out either way: the
  hold ends by itself 2 minutes later.
- A payment that left for a bank's page and came back failed (the Session still open, its payment
  `requires_payment_method` or `canceled`) is released by the page the customer lands on, which
  says the booking was not paid. While the payment may still go through, that page waits.
- An unpaid home visit that is never paid leaves a cancelled Order on the Orders page, as an
  abandoned shop checkout does.
- A payment that completes after its hold has run out is still booked. If the day was given to
  someone else in between, or two customers held the same day in the same moment (ADR 0013's
  last-writer-wins) and this one paid, both are on the calendar, the Order is flagged and Staff are
  told on Telegram to check and move one. If the hold was already removed, nothing can be booked (the
  address went with it): the Order is flagged and Staff contact the customer to set a time.
- A cancelled paid visit reaches its Order through the reminder's cancel step. A visit Staff delete
  in Google Calendar is only noticed while WhatsApp reminders are on, as for any appointment; with
  them off, the Order's timeline has no cancel note.
- A payment that starts inside the 15 minutes and ends after them (a bank page, PayNow) is still
  taken and booked, as any payment that completes after its hold ran out is.
- If the Customer cannot be made when the fee is paid, the payment and the booking still go through
  and the failure is logged: the Order is then without a Customer.
- A repeat of Stripe's paid notice at the same moment can send the WhatsApp confirmation twice. No
  money moves twice: the Order is confirmed once.
- The measurement fee and the pillow are still paid at the visit, as in the studio.

## Deferred

Taking the fee for a home visit Staff book by hand, and charging more than the one fee (a deposit on
the pillow) at booking.
