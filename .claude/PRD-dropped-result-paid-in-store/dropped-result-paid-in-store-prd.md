# PRD — Record a Dropped Result as paid in store

**Status:** decisions settled (owner, 2026-12-19); slices 01 and 02 built on
`claude/ecstatic-mccarthy-wiryec`.
**Issue:** not filed. Each slice is a file under [`issues/`](issues/README.md).
**Owner request (2026-12-19):** "for dropped Results, when we link a result to a customer, give the
staff an option to also mark it as paid instore as well, which will also count as a paid order
(even tho the payment link didnt go through but we should use our "paid in store" options) else i
wont be able to see the customer images and fitting measurements in our customer details page."
Then: "sometimes the staff might need a manual way to link the dropped results to an order and
link to the customer as well. so yes it will be recorded as sale, points give, etc".
**Builds on:** ADR 0066 (an in-person customisation is paid at the counter: Pay in-store and
*Mark as paid*), ADR 0056 (a Staff order marked paid outside Stripe), ADR 0067 (Results end at
payment; *Dropped*), ADR 0051 amendment and `PRD-customer-account-view` (link a Dropped Result to
a Customer).

## Problem statement

1. **A customer who paid in store can still read *Dropped*.** Staff press **Pay**, the customer
   pays some other way (the shop's printed PayNow QR, cash), nobody presses *Mark as paid*, and the
   link expires: the Order is cancelled and the Result reads *Did not pay*. Or Staff press *Save
   without purchasing* and take the money anyway: *Saved, not bought*.
2. **Nothing on Results turns one into a paid Order.** The only way to make an Order from a Result
   is the configurator's review step on a Staff device. Results can link a Dropped Result to a
   Customer, but it stays unpaid.
3. **An unpaid Result is missing from the Customer page's fittings.** The Customer page reads
   measurements from paid Orders only (`listResultFittings` reads `customer_purchase_lines`, which
   needs `paid_at`), so a customer who paid but whose Result dropped has no fitting on file.

## Owner decisions (2026-12-19)

1. **Only *Did not pay* and *Saved, not bought*.** The other Dropped reasons (*Stopped at …*, *Left
   at the card step*, *Declined*, *Hold expired*, *Cancelled*) get no such option. Amended the same
   day: *Left at the card step* is offered too, for a customer who paid at the counter instead of
   entering a card (slice 03). Amended again that day: *Hold expired* with no card hold, a card
   step the 7-day sweep closed, is offered too (slice 04).
   **Replaced 2026-12-20** (owner, slice 06): *every* Dropped Result, *Cancelled*, *Declined*,
   *Hold expired* with or without a card hold and a finished Draft included, provided it has no open
   or paid Order, no live card hold (Stripe says a recorded hold was released), is not Assist link or
   Partner-assisted, and has a build that can be priced. Staff fill in a missing build first
   (*Finish customisation…*, slice 05). The price still comes from Costings: nobody types one.
2. **The Sale is dated when the Result was made** (`mp_config_responses.created_at`), not when
   Staff record it. This replaces ADR 0056's "dated by when Staff marked it" for this path only.
3. **Always in store, never shipped.** The Order is **Self-collect** at one of our studios, with no
   shipping charge and no courier label, whatever delivery the Result had before.
4. **A *Don't email a receipt* box.** Unticked by default: the order confirmation and the payment
   receipt with its **Invoice** go as for any paid Order. Ticked, neither is sent.
5. **It is a real sale.** Everything *Mark as paid* does runs: the ledger `charge`, a **Sale**,
   stock taken, the discount code counted, **Points** earned on the account, the Result *Done*.
6. **From the link popup and from the row menu.** The option sits in the *Link customer…* confirm
   step, and the Dropped row menu has *Record in-store payment…* for a Result whose email is
   already right, on Results and on the Customer page.

## What it is

An in-store payment recorded for a Dropped Result is the **Pay in-store** path of ADR 0066, started
from Results instead of the review step, and settled at once by *Mark as paid*:

1. `createOrderFromResult` makes the unpaid Order from the Result, priced from Costings, with the
   Result's Self-collect address at the studio Staff pick (the Result's own Location when it is one
   of our studios). The Result is claimed `awaiting_payment` with its Order, its delivery written
   as Self-collect in the same claim.
2. `markStaffOrderPaid` settles it with the way Staff say it was paid: one of *Outside Stripe*
   (Cash, PayNow or bank transfer to our account, Another way with a note), or a Stripe payment of
   that total from the last 7 days. An outside-Stripe payment is dated at the Result's creation; a
   Stripe payment by Stripe's own time, as on the Order page.
3. A Self-collect Order is handed over at payment (delivered at the paid time) unless its Result
   was saved as a **Pre-order**, which is confirmed and marked collected from the Order page later.

No new state. If the Order is made and marking it paid fails, it is an ordinary unpaid Pay in-store
Order: the Result is in *To do* ("Awaiting payment: Mark as paid on its Order"), and Staff finish it
on the Order page. Two presses at once make one Order, by the claim guard the configurator's Pay
already relies on (statechart: `PRD-in-person-customisation-payment/statechart`).

## Consequences the owner accepted

- **Dated at the Result's creation.** The Order's `paid_at`, its ledger `charge`'s `occurred_at`,
  and, when handed over, its `delivered_at` all take that time, so:
  - the Sale lands in the week or month the customisation was made, which may be a period already
    reported;
  - the Order's `paid_at` can be earlier than its `created_at`;
  - Points follow the rules of that date: a Result made before Points went live
    (`points_launch_at`) earns none, and one more than 30 days old has its Points usable at the
    next daily run;
  - a partner's held commission, if the Result carried a referral, starts its hold from that date.
- **Priced now.** The total is the Result's Costings price today, with the discount the Result
  saved. Staff see it before they record it; if Costings changed since the customer paid, it may
  not match what they paid. Nobody types an amount (ADR 0001).
- **Stock is taken now** and may go below zero, as at the counter.
- **A *Did not pay* Result keeps its cancelled Order**; the paid one has a new order number.
- **Receipt email.** It goes to the Order's email, which is the linked account's: for a **Sleeper**'s
  Result, the account holder's.

## Slices

See [`issues/README.md`](issues/README.md).

## Out of scope

- ~~The other Dropped reasons (owner decision 1).~~ In scope since 2026-12-20 (slice 06).
- Finishing an *ended* build that cannot be priced (a *Cancelled*, *Declined* or *Hold expired*
  Result with no size, tier, length or fillings): refused with the reason; *Finish customisation…*
  is for a Draft only (slice 05), and a held one is fixed with *Save assignment*. Open item for the
  owner (slice 06).
- Assist link and Partner-assisted Results: still paid by the customer or their card hold (2026-12-20).
- A Staff device's *Save without purchasing* on a finished Draft's review step still overwrites its
  answers and contact (not its build or price), as for any held *Saved, not bought* Result: open
  item for the owner (2026-12-20).
- Showing an unpaid linked Result's measurements on the Customer page: the paid Order is the way
  (owner, 2026-12-19).
