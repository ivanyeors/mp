# 06 — Record any Dropped Result as paid in store, Cancelled and Declined included

**Issue:** not filed
**Type:** AFK, money
**Status:** built
**Blocked by:** 05
**Labels:** `enhancement`, `area:admin`

## Goal

The owner linked a customer to a Dropped Result and found no *They paid in store* box: it was
hidden by design for *Cancelled*, *Declined*, *Stopped at …* and *Hold expired* with a card hold.
The owner (2026-12-20): "there are some scenarios where the customization gets stuck and they have
to move on to manually pay … what i meant was just to have a manual input from staff so that they
can link to customer and mark it as paid."

Owner decisions, 2026-12-20, replacing decision 1 of 2026-12-19:

1. **Every Dropped Result.** Any Dropped Result with no live card hold and no Order. Staff fill in
   the build first if it is missing (*Finish customisation…*, slice 05), then link and mark it paid.
2. **Priced from Costings**, as before. Nobody types an amount.

Assist link (`source = staff_assisted`) and Partner-assisted (`attribution_source = assist`)
Results stay excluded.

## What was built

- **The rule** (`lib/results/paid-in-store-rules.ts`, `paidInStoreVerdict`, `paidInStoreRefusal`):
  a Dropped Result is offered unless it has an Order, is Assist link or Partner-assisted, is a
  Draft (finish it first), had its balance paid online, holds a card while not ended, or has no
  size and tier (Mpillow) or length (Mbolster). Each refusal is one sentence saying what to do, in
  that order, so an Assist link Draft is never told to press *Finish customisation…*.
- **A card hold is checked with Stripe.** Stored columns cannot tell a released hold from a live
  one: *Cancel* and *Decline* keep `payment_intent_id` after releasing it, and *Force cancel* keeps
  it when the release failed. So for an ended Result that names a hold, the server reads that
  PaymentIntent from Stripe at quote and at record: only `canceled` (released, and final in Stripe)
  passes. `requires_capture` is refused "A card is still held", `succeeded` as charged online,
  anything else as not released yet, and no answer from Stripe as "Couldn't check". The claim then
  matches that exact hold id and clears it, so a Result that got a new hold in between is not
  claimed; an undo puts the hold id back.
- **The claim** (`lib/staff-orders/from-result.ts`): `transitionResult`'s `order` now also takes
  `cancelled` and `declined` (with no live hold). The review step still refuses any ended Result.
  The claim takes each build from the status it read; an undo gives that status back.
- **Paired build:** the builds carried are the ones the Results list shows together: the anchor
  and its partner, except a partner that ended while the anchor has not (a companion dropped at
  Accept or cancelled on its own), which is left out and the anchor recorded alone. Every carried
  build must qualify. The Order is checked to carry exactly those builds before it is made.
- **Reorder:** any carried build that ended is checked for an open *Reorder this build* chain.
- **Link customer…** shows one line when the Result can't be recorded: "Can't record an in-store
  payment here: <reason>", including the Orders permission.

## Acceptance criteria

- [x] Offered for any Dropped reason meeting the conditions (`results-paid-in-store.test.tsx`,
  `account-queue.test.ts`, `dropped-paid-in-store.test.ts`).
- [x] A possibly-live hold is refused, never guessed (`dropped-paid-in-store.test.ts`, MONEY tests).
- [x] Recording is unchanged: one Order, paid, Self-collect, dated at the Result, Costings price.
- [x] Undo gives `cancelled`/`declined`/`expired` back with the hold id; if a build can't be put
  back the unpaid Order is kept in *To do* instead of deleted; two presses make one Order.
- [x] An ended Result whose Balance payment landed online is refused as "balance paid online"
  (`dropped-paid-in-store.test.ts`, `late-balance-payment.test.ts`).
- [x] An unpriceable build never reaches Order creation; the refusal says what to do.
- [x] A pair is never recorded with a listed build left out.
- [x] The reorder exclusion holds for every ended reason.
- [x] The reason line shows for each refusal.
- [x] No new status, table or migration.

## Open

- **A kept unpaid Order has no audit entry.** When an undo cannot put a build back, the Order is
  kept unpaid and Staff are told. That refusal carries the Order id but not its number, so
  `order.staff_create_from_result` is not written to the audit log and the Order has no
  "Order made by" timeline line. Found in the second money review (2026-12-20), left open.
- **A reopened Result misses the late-payment stamp.** If an ended Result is resubmitted on the
  configurator before its late Balance payment lands, it is `held` when the payment arrives, so
  the webhook records only the generic failure and does not stamp it. Same review, left open.
- **A Balance payment paid after the Result was recorded in store (Scenario A).** Accept opens a
  Balance payment Checkout and leaves the Result `assigned`. If Staff cancel it, record it as paid
  in store, and the customer then pays that still-open Checkout, the money lands in Stripe with the
  Result already on a paid Order. The webhook records a failure naming that Order and saying that,
  if it is paid, the customer has paid twice and the online payment needs refunding; nothing
  refunds it automatically. (It records nothing when the payment is the one Accept itself already
  put on the Result and its Order.) The fuller fix: store
  the Balance payment Checkout session id on the Result and expire it at Cancel, Decline, the
  expiry sweep and the record claim. That needs a database column, so it is left to the owner.
  (Scenario B, paid online before Staff record it, is closed: the webhook stamps the ended Result
  and record-as-paid refuses it as "balance paid online".)
  Owner, 2026-12-20: once Staff have marked it paid, a customer who presses Accept is sent to that
  paid Order. Accept already does this (a `captured` Result answers with its Order and opens no
  payment page; pinned in `app/api/results/[id]/accept/__tests__/topup-email.test.ts`). What is
  left is only a Stripe payment page the customer already had open before Staff recorded it.
- **Existing, not changed here:** resubmitting an ended Result from the configurator
  (`app/api/results/hold/submit.ts`) writes `held` with `payment_intent_id` null, so a
  Force-cancelled Result whose release failed loses its live hold id and could then be recorded
  with no Stripe check.

- An ended Result with no priceable build cannot be finished by hand: *Finish customisation…*
  writes `held` from a Draft, and extending it to an ended status would reopen that Result.
  Refused with "make a new customisation for them on a Staff device and press Pay in-store".
