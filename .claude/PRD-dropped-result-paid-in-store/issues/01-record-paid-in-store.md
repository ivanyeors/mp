# 01 — Server: record a *Did not pay* or *Saved, not bought* Result as paid in store

**Issue:** not filed
**Type:** AFK, money
**Status:** built
**Blocked by:** none
**Labels:** `enhancement`, `area:admin`, `area:payments`

## Goal

One call turns a Dropped Result that reads *Did not pay* or *Saved, not bought* into a paid,
Self-collect Order on the Result's account, dated when the Result was made.

## What to build

- `GET /api/results/[id]/paid-in-store` (`results` and `orders`): whether the Result can be
  recorded, and if not why; if so, its total priced as Self-collect, the currency, the email the
  Order goes to, the date it will be dated, our studios with an address and which one to start on
  (the Result's Location when it is one of them).
- `POST /api/results/[id]/paid-in-store` (`results` and `orders`), body
  `{ studioId, paid: PaidHow, sendReceipt, total }`:
  - Refuses unless every build of the Result (both of a **Paired build**, leaving out one that has
    ended, as the Results list does) is Dropped as *Did not pay* or *Saved, not bought*, has an
    email or a Customer, and can be priced.
  - Refuses, making nothing, when the total priced now is not the `total` the popup showed, and
    checks a Stripe payment against that total before the Order is made.
  - `createOrderFromResult` with a Self-collect override: the Order and the Result's claim carry the
    studio's collection address, no shipping method, no shipping charge. If the claim is undone,
    each Result gets back what it had (its delivery, its `assigned_at`), so a *Did not pay* Result
    still reads *Did not pay*.
  - `markStaffOrderPaid` with `PaidHow`. An outside-Stripe payment is dated at the anchor Result's
    `created_at` (never later than now); a Stripe payment keeps Stripe's own time. The timeline and
    the ledger's metadata say it was dated by the customisation. `sendReceipt: false` sends neither
    the order confirmation nor the payment receipt.
  - An archived Result comes out of the archive once its Order claims it: the database's
    `unarchive_moved_result` trigger does that for any Result whose status or Order changes.
  - An Assisted Result is recorded like any other (owner, 2026-12-19): Staff judge whether its
    customer paid at the counter. The configurator's own Pay in-store still refuses it. A
    Partner-assisted one is refused: it keeps its card hold.
  - The Order made and not marked paid is returned with its id, so Staff can finish it on the Order
    page. Audit Log: `order.staff_create_from_result` (with `pay: "dropped_in_store"`) and
    `order.mark_paid`, as the two existing routes write.
- Nothing changes for the configurator's Pay, or for the Order page's *Mark as paid*. Pay in-store
  no longer carries a pair's build that has ended (declined, expired, cancelled) into the Order: it
  used to refuse such a pair as holding a card hold.

## Acceptance criteria

- [x] A *Did not pay* Result with a delivery address becomes a confirmed, delivered Self-collect
      Order: shipping 0, no label scheduled, `paid_at`, `delivered_at` and the ledger charge's
      `occurred_at` at the Result's `created_at`, the Result `captured`, stock taken, emails sent.
- [x] `sendReceipt: false` sends no email and still settles everything else.
- [x] A *Saved, not bought* Result is recorded the same way.
- [x] Refused, with nothing made: *Stopped at …* (a Draft), *Left at the card step*, *Declined*,
      *Hold expired*, *Cancelled*, a Result not on *Dropped*, a Result with no email, a build with
      no fillings, a studio that is not ours.
- [x] A Paired build makes one Order with both builds.
- [x] Pressed twice at once: one Order.
- [x] Marking paid fails: the Order is left unpaid with the Result `awaiting_payment`, and the id
      comes back.
- [x] A Stripe payment is dated by Stripe, not by the Result.
- [x] The configurator's existing undo keeps working (the from-result tests pass unchanged).
- [x] A total that changed since the popup opened, and a Stripe payment for another amount,
      refused or already taken, are refused with nothing made.
- [x] A Paired build whose other build is a Draft is refused; one whose other build has ended is
      recorded on its own, and asked for by the build that has ended, refused.
- [x] An archived Result comes out of the archive
      (`supabase/tests/result-archive/assert-unarchive-on-claim.sql`, run by
      `scripts/check-dropped-filter-sql.sh`).
