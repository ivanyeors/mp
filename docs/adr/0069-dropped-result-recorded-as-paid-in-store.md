# A Dropped Result with no live card hold can be recorded as paid in store

Status: Proposed (owner decisions 2026-12-19, amended 2026-12-20; PRD `dropped-result-paid-in-store`). The decisions
are the owner's; the record waits for the owner to read it.

Amends ADR 0066 (Pay in-store is pressed at the review step of a Staff device), ADR 0056 (an Order
marked paid outside Stripe is dated when Staff mark it) and ADR 0067 (a **Dropped Result** leaves
*Dropped* when the customer continues or Staff press **Pay**).

## Context

A customer sometimes pays at the counter for a customisation the platform still holds as unpaid.
Staff press **Pay**, the customer pays the shop's printed PayNow QR or in cash, nobody presses *Mark
as paid*, and the link expires: the Order is cancelled and the Result reads *Did not pay*. Or Staff
press *Save without purchasing* and take the money anyway: *Saved, not bought*. Or a customer Staff
measured reaches the card step on the Staff device and pays at the counter instead of entering a
card: *Left at the card step*, or *Hold expired* once a week has passed.

Nothing on Results turned such a Result into a paid Order: only the review step makes an Order from
a Result. Results could link it to a **Customer**, but it stayed unpaid. The Customer page shows
fittings, photos and the pillow only from a paid Order, so the customer who paid had none on file.

The owner (2026-12-19): "sometimes the staff might need a manual way to link the dropped results to
an order and link to the customer as well. so yes it will be recorded as sale, points give, etc".

## Decision

**Staff record the in-store payment of a Dropped Result whose every build reads *Did not pay*, *Saved, not bought*, *Left at the card step* or *Hold expired* with no card hold. One press makes the Pay in-store Order (ADR 0066) and marks it paid (ADR 0056):
a real Sale.**

- **Which.** *Replaced 2026-12-20 (below): every Dropped Result with no live card hold.* On
  2026-12-19: only those four reasons; *Stopped at …*, *Declined*, *Cancelled* and a *Hold expired*
  Result that had a card hold were not offered. Staff judge whether the customer paid: the owner
  (2026-12-19) added *Left at the card step* for "the assisted in-store real person that paid",
  and that day every unarchived Dropped Result Staff had measured read it; then *Hold expired*
  with no card hold, which is the same Result a week later. Pay in-store's refusals still hold: an Assisted Result
  is paid by its customer from the finish page, and a Partner-assisted one keeps its card hold.
- **A card step that never finished.** Recording passes a build whose card step started
  (`authorized_amount`) only while it has no card; the configurator's Pay in-store still waits for
  the card, and a Partner-assisted Result is not offered. The claim takes every build in one
  statement, each with no card, so a card that lands first wins and never lands on one build of a
  pair alone. Each build's card-step amount is then cleared: the Result holds no card request, so a
  fallback Order cancelled unpaid reopens it as *Did not pay*. A card that lands after finds the
  Result captured: the card link no longer opens Checkout, and an open Checkout page that completes
  is refused and its hold released, so nothing is charged.
- **A card step that ran out.** After 7 days the sweep moves an unrecorded card step to *Hold
  expired*. It is offered while it has no card hold (`payment_intent_id`; a card that lapsed
  unused counts as none, as at the card step), a card-step amount, no balance paid online, and no
  open Result the customer made from it with *Reorder this build*, directly or down a chain of
  reorders. The claim takes each build from the status it read, and an undo gives that status
  back. Its companion in a **Paired build** expired with it and is carried, as the Results list
  shows them together; an expired build whose anchor has not ended is not recorded on its own. The
  configurator's own Pay in-store resubmits an ended Result, which makes it held again, as before
  (ADR 0067).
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
- **Both builds or neither.** *Restated 2026-12-20 (below).* Every build of a **Paired build** that has not ended must read one
  of the four, the same pair the Results list shows. A build that has ended
  (declined, expired, cancelled) is left out, and the other is recorded on its own; when the anchor
  itself has ended, every build is carried and must qualify.
- **Out of the archive.** An archived Result comes out of the archive and shows under *Done*: the
  database does that for any Result whose status or Order changes (`unarchive_moved_result`). A
  record that fails after its claim puts it back in *Archived*.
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

## Amended 2026-12-20: a Draft Staff finish by hand

The owner (2026-12-20): "some dropped results also doesnt show the amount, can we get another
worker to find a way to allow staff to manually 'finish' the customisation flow, because there are
some scenarios where the customization gets stuck and they have to move on to manually pay."

Those rows are **Draft Results** made on a Staff device: the configurator stopped (*Stopped at …* or
*Saw their recommendation*), the customer paid at the counter anyway, and the Draft had no build and
no price, so Results showed "Not sized yet" and "—" and nothing could be recorded as paid. Owner
decision 1 above left *Stopped at …* out; this request amends it.

- **Finish customisation… on Results.** A Draft on *Dropped* has *Finish customisation…* in its row
  menu (`results`). It opens the Result page on its assignment panel, where Staff choose the build as
  for any Result (Mpillow: size and tier; Mbolster: length; the Filling Template and its fillings)
  and press *Save assignment*. Measurements may be missing: Staff measured by hand.
- **It lands in a state that exists.** Saving writes `status = held` with the build and its price
  from **Costings**, `assigned_at` left empty, the same state *Save without purchasing* leaves. It
  reads *Saved, not bought* and stays on *Dropped*, so every rule written for that reason applies
  unchanged: *Record in-store payment…* and the *They paid in store* box in *Link customer…* are
  offered, and recording makes the paid Pay in-store Order exactly as above. No new status, no
  migration.
- **It moves no money.** No email to anyone, no card hold, no Order. The save is refused when the
  configurator saved the Draft again while it ran (`updated_at`).
- **Once finished it is no longer a Draft.** The configurator's autosave and the **Continue link**
  refuse a non-null status, and a **Draft reminder** goes only to `status is null`: the customer's
  own link can no longer change it. A Staff device still on its review step can press *Save without
  purchasing*, which is accepted for Staff and overwrites its answers, email and phone (not its
  build or price), as for any held *Saved, not bought* Result: an open item for the owner. The
  Result page's Answers line reads *Finished by Staff*, not *Draft*.
- **Not offered** on an Assist link Draft (`source = staff_assisted`), a Partner-assisted one
  (`attribution_source = assist`), or one with a card hold or an Order; the assign endpoint refuses
  them too. It *is* offered on a guest's own online Draft: every Draft in the database has
  `source = 'manual'`, and an online one is told apart only by `data.configurator`. Once Staff
  finish a guest's Draft, the guest's **Continue link** and autosave refuse it, **Draft reminders**
  stop, and its channel on Results reads *In store* (corrected 2026-12-20).
- **A Paired build:** each build is finished on its own, and record-as-paid is offered only once both
  are, as before ("both builds or neither").
- **An unfinished Draft is still refused** record-as-paid, with a reason telling Staff to press
  *Finish customisation…* first.

## Amended 2026-12-20: every Dropped Result with no live card hold

The owner linked a customer to a *Cancelled* Result and found no *They paid in store* box, then:
"there are some scenarios where the customization gets stuck and they have to move on to manually
pay … what i meant was just to have a manual input from staff so that they can link to customer
and mark it as paid." Asked directly, the owner decided:

1. **Every Dropped Result** (replaces "Which" above): any reason, *Cancelled*, *Declined*, *Hold
   expired* with or without a card hold and a finished Draft included, provided it has no Order
   still open or paid (a cancelled unpaid one, as in *Did not pay*, is fine), no live card hold, is
   not Assist link or Partner-assisted (unchanged), and has a build that can be priced. Staff fill
   in a missing build first.
2. **Priced from Costings**, as before. Nobody types an amount.

Rules settled for it:

- **A live card hold is asked of Stripe, never guessed.** The stored columns cannot tell a released
  hold from a live one: *Cancel* and *Decline* keep `payment_intent_id` after releasing it, and
  *Force cancel* keeps it when the release failed; only Stripe's own lapse (`payment_intent.canceled`,
  automatic) clears it, and only on `held`/`assigned`. So a Result with no `payment_intent_id`
  qualifies, and one that names a hold is read from Stripe at quote and at record: only `canceled`
  (released, final in Stripe) passes. `requires_capture` is refused "A card is still held: release
  that hold in Stripe first"; `succeeded` as charged online; any other status as not released yet;
  no answer from Stripe as "Couldn't check … try again". A Result that is not ended and names a hold
  is refused without asking. Recording while the card is still authorised would take the money
  twice, once at the counter and once if the hold were captured, and keep the customer's funds
  blocked for days.
- **The claim matches that hold.** It takes each build from the status it read (`held`, `expired`,
  `cancelled` or `declined`; the lifecycle's `order` transition now takes the last two too, with no
  live hold), only while `payment_intent_id` is still the hold Stripe said was released (or still
  empty), and clears it, so the captured Result names no card. An undo gives both the status and the
  hold id back and deletes the Order, but only when every build was put back; otherwise the Order is
  kept unpaid and the Result stays `awaiting_payment` in *To do*, as when marking paid fails. A
  fallback unpaid Order that Staff cancel reopens the Result as *Did not pay* (`held`, no hold id),
  whatever it read before, as for *Hold expired*. A card cannot land on an ended Result: the card
  attach takes only `held`.
- **A Balance payment that lands after the Result ended.** Accept opens a Balance payment Checkout
  and leaves the Result `assigned`; Staff can then cancel or decline it while that Checkout is
  still open. The webhook now also stamps `topup_payment_intent_id` and `topup_paid_at` on a
  `declined`, `expired` or `cancelled` Result with no Order (still recording a webhook failure, since
  the money must be settled by hand), so record-as-paid refuses it as "balance paid online". If the
  Balance payment lands after the Result was recorded as paid in store (it already has an Order),
  the webhook failure names that Order and says that, if it is paid, the customer paid twice and the
  online payment needs refunding. It says nothing when the payment is the one the customer's own
  Accept already put on the Result and its Order, so a late webhook never asks for a refund of a
  payment that was used. Once Staff have recorded it, a customer who presses Accept is sent to
  that paid Order and no payment page opens (owner, 2026-12-20; Accept answers a `captured` Result
  with its Order). Open for
  the owner: the Checkout itself stays open until Stripe expires it. The fuller fix stores the
  Balance payment Checkout session id on the Result and expires it at Cancel, Decline, the expiry
  sweep and the record claim; it needs a database column.
- **Paired build (replaces "Both builds or neither").** The builds carried are the ones the Results
  list shows together: the anchor and its partner, except a partner that ended while the anchor has
  not (a companion dropped at Accept, ADR 0026, or cancelled on its own), which is left out and the
  anchor recorded alone; asked for by that ended companion, it is refused, naming the build to
  record. Every carried build must qualify. Builds that ended together (cascade from the anchor) are
  carried together. Before the Order is made, it must carry exactly the builds checked; otherwise
  nothing is made ("This Paired build has changed"). A pair whose builds name different holds is
  refused, to be settled by hand.
- **Reorder** (unchanged, widened): any carried build that ended is checked for an open Result made
  from it with *Reorder this build*, for every reason.
- **A build that cannot be priced** is never sent to Order creation. A Draft: "Finish customisation
  first". A Result with no size and tier (Mpillow) or length (Mbolster): refused with "make a new
  customisation for them on a Staff device and press Pay in-store". A held one with no fillings:
  "choose its build and fillings, press Save assignment". An ended one with no fillings: refused,
  since *Finish customisation…* writes `held` from a Draft and would have to reopen an ended Result
  to reach it; an open item for the owner.
- **The reason line.** When the Result can't be recorded, *Link customer…*'s confirm step shows
  "Can't record an in-store payment here: <reason>", from the same rule the server refuses with,
  checked in this order: an Order, not Dropped, Assisted, Partner-assisted, Draft, balance paid
  online, card held, no build. Without the Orders permission it says that. A hold that needs Stripe
  shows the box; ticking it asks the server, which shows Stripe's answer.
- **No new state**, no table, no migration.
