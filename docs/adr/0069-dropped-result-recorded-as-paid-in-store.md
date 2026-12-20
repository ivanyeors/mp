# A Dropped Result that reads Did not pay, Saved, not bought, Left at the card step or Hold expired with no card hold can be recorded as paid in store

Status: Proposed (owner decisions 2026-12-19; PRD `dropped-result-paid-in-store`). The decisions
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

- **Which.** Only those four reasons. *Stopped at …*, *Declined*, *Cancelled* and a *Hold expired*
  Result that had a card hold are not offered. Staff judge whether the customer paid: the owner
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
- **Both builds or neither.** Every build of a **Paired build** that has not ended must read one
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
  refuse a non-null status, and a **Draft reminder** goes only to `status is null`.
- **Not offered** on an Assist link Draft (`source = staff_assisted`), a Partner-assisted one
  (`attribution_source = assist`), or one with a card hold or an Order; the assign endpoint refuses
  them too. A Draft whose held state would leave *Dropped* (an online purchase, which held is *To
  do*) is not offered either.
- **A Paired build:** each build is finished on its own, and record-as-paid is offered only once both
  are, as before ("both builds or neither").
- **An unfinished Draft is still refused** record-as-paid, with a reason telling Staff to press
  *Finish customisation…* first.
