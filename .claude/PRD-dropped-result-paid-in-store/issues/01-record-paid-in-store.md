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
  `{ studioId, paid: PaidHow, sendReceipt }`:
  - Refuses unless every build of the Result (both of a **Paired build**) is Dropped as *Did not
    pay* or *Saved, not bought*, has an email or a Customer, and can be priced.
  - `createOrderFromResult` with a Self-collect override: the Order and the Result's claim carry the
    studio's collection address, no shipping method, no shipping charge. If the claim is undone,
    each Result gets back what it had (its delivery, its `assigned_at`), so a *Did not pay* Result
    still reads *Did not pay*.
  - `markStaffOrderPaid` with `PaidHow`. An outside-Stripe payment is dated at the anchor Result's
    `created_at` (never later than now); a Stripe payment keeps Stripe's own time. The timeline and
    the ledger's metadata say it was dated by the customisation. `sendReceipt: false` sends neither
    the order confirmation nor the payment receipt.
  - Once paid, the Results are unarchived, so an archived one shows under *Done*.
  - Pay in-store's refusals still hold: an Assisted Result (its customer pays from the finish
    page) and a Partner-assisted one are refused with that reason.
  - The Order made and not marked paid is returned with its id, so Staff can finish it on the Order
    page. Audit Log: `order.staff_create_from_result` (with `pay: "dropped_in_store"`) and
    `order.mark_paid`, as the two existing routes write.
- Nothing changes for the configurator's Pay and Pay in-store, or for the Order page's *Mark as
  paid*.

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
- [x] An archived Result is unarchived once paid.
