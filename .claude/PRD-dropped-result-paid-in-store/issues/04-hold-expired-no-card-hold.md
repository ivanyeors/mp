# 04 — Record a *Hold expired* Result with no card hold as paid in store

**Issue:** not filed
**Type:** AFK, money
**Status:** built
**Blocked by:** 03
**Labels:** `enhancement`, `area:admin`

## Goal

A *Left at the card step* Result that nobody records within 7 days is moved to *Hold expired* by
the daily sweep (`expireCardRequests`). The customer may still have paid at the counter. Staff
record that payment the same way as a *Left at the card step* one.

The owner (2026-12-19): "allow "Hold expired" Results that never had a card, in a later PR". On the
live data that day, one Result read *Hold expired* with no card hold (a card-step amount, Staff
measured, archived); the four *Left at the card step* Results from 2026-12-16 reach the sweep
around 2026-12-23.

## What counts

A build that reads *Hold expired* qualifies only while all of these hold:

- **No card hold** (`payment_intent_id` null). The sweep only expires a card step with no card. A
  card authorised and then lapsed (Stripe cancels it after 7 days; the webhook clears
  `payment_intent_id`) qualifies too: nothing was taken, as for *Left at the card step*. A hold the
  results cron expired keeps its `payment_intent_id` and is refused: the customer had a card.
- **A card-step amount** (`authorized_amount` set): it reached the card step. A Result with none
  never did (an Assisted one expired by the cron, which is refused anyway).
- **No balance paid online** (`topup_paid_at` null): a Result paid online is not recorded twice.
- **Not ordered again and still open.** The customer can press *Reorder this build* on an expired
  Result's page, and again on a declined one. While any Result in that chain has not ended
  (`reordered_from`, followed down), recording the old one is refused. It is read before the
  claim, so a Reorder pressed in the same seconds as Record slips past (a `ponytail:` in the code).

Assisted and Partner-assisted Results stay refused, as for every reason.

## What to build

- `hold_expired` joins `PAID_IN_STORE_REASONS`, with the conditions above in `paidInStoreReason`;
  the row menus, the link popup and the server offer it alike. The refusal says which condition
  failed ("but its card was held", "but its balance was paid online", "but it never reached the card
  step").
- The Result lifecycle's `order` transition takes an `expired` Result with no card hold, as it takes
  a `held` one. On the review step the planner still takes only a `held` Result. The configurator's
  own **Pay in-store** route resubmits first, and a resubmit makes any ended Result `held` again,
  as before this slice (ADR 0067: a Dropped Result leaves *Dropped* when Staff press **Pay**).
- The claim takes each build from the status the plan read (`held` or `expired`), in one statement.
  An undo gives each build back the status it had, so a failed record leaves it reading *Hold
  expired* with its card-step amount, and back in *Archived* if it was there (the claim's status
  change takes it out; the undo puts `archived_at` back in a separate write).
- A **Paired build** whose anchor has expired carries its companion too, as the Results list shows
  them together: both expired builds are one Order. A companion that ended another way (declined,
  cancelled) is carried and refused, so the pair is not offered, matching the list. An expired
  build whose anchor has not ended is refused: the anchor is recorded on its own, as before.

## Why a card that arrives later is safe

The same as slice 03: the card link opens Checkout only for a held Result waiting for a card, and
`attachHoldPaymentIntent` attaches only to a held one. An expired or recorded Result is neither, so
a late card is refused and its hold released.

## Acceptance

- [x] An expired Result with a card-step amount and no card hold quotes `hold_expired` and records a
  paid, Self-collect Order at today's Costings price, dated at the Result; the Result is captured.
- [x] A card that arrives after it was recorded is not attached.
- [x] A Paired build whose two builds expired together is one Order, asked for by either build.
- [x] A pair whose other build was cancelled is refused.
- [x] If the pair's second build fails to fill in, both go back to *Hold expired* with their amounts.
- [x] A build that changes status while its Order is being made is not claimed.
- [x] Refused, with the reason: its card was held; its balance was paid online; no card-step
  amount; ordered again and that Result, or one ordered again from it, still open (allowed once it
  ends); an expired build whose anchor has not ended.
- [x] An archived one that fails after its claim goes back to *Archived*.
- [x] The review step's own planner still takes only a held Result.
- [x] The Results row menu and the Customer page offer it, and not once a card was held; each wrong
  version above fails a test.
