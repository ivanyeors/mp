# 08: Money taken, Result not settled

Parent: `../results-vs-orders-prd.md`. Found 2026-12-17 while checking where paid Results land
(slice 03). Not caused by this PRD: the same code is on `main`.
Type: AFK (owner chose the proposed answers to A and B, 2026-12-17). Blocked by: 03.
Money path (`app/api/results/[id]/accept/route.ts`, `app/api/cron/results-sla/route.ts`):
owner review and the `reviewer` subagent. Slices 01 to 07 changed no Result or Order status;
this one does.

## What exists (audit, 2026-12-17)
`POST /api/results/[id]/accept` claims the Result (`accepted`), captures the hold, inserts the
Order as paid, then writes `captured` and `order_id` on the Result. Two failures in between
leave money taken and the Result wrong:

1. **Captured, no Order.** The Order insert (or its items) fails after `captureHold` succeeded.
   `releaseClaim` puts the Result back to `assigned`. Staff see it under *Waiting on customer*
   with "Hold ends in…" and *Request payment*. If the customer accepts again it heals (capture
   is skipped when the intent is `succeeded`). If nobody does, the cron expires it at the
   hold's end, tries to release a hold that is already captured (the error is swallowed),
   sends the customer the "unpaid" expiry email, and the Result lands in *Dropped* with the
   money kept. Reminders also keep asking this customer to pay.
2. **Order made, Result not linked.** The request dies, or the Result update fails, after the
   Order exists. The Result stays `accepted` with no `order_id`: *To do*, "Accept interrupted:
   check Stripe and Orders". The Order is paid and on Orders, but not under *Custom builds*
   and with no build spec, because no Result points at it. Nothing offers a way to finish it;
   the `ponytail:` note in the route says it "needs a human".
3. **Nothing reconciles.** The webhook handles no `payment_intent.succeeded` for a Result
   hold, and the cron reads only `held` and `assigned`.

## Owner decisions (2026-12-17: the proposed answer to each)
- **A. After a capture, never hand the Result back to the customer.** Proposed: once
  `captureHold` has succeeded, a later failure leaves the Result `accepted` (no release), so it
  shows in *To do* and the cron never expires, reminds or emails it. Cost: the customer's own
  retry no longer heals it; Staff finish it (below). Alternative: keep the retry and add a
  stored "payment taken" stamp the cron and the row read (a new column, `supabase/`).
- **B. Who finishes it.** Proposed: a Staff button on the Result, *Finish this Order*. An
  automatic finish by the cron is the alternative; it creates Orders with nobody watching.

## Build (on the proposed answers)
- Accept route: a failure after a successful capture does not call `releaseClaim`. A failure
  before the capture releases as today.
- *Finish this Order* on a Result that is `accepted` with no `order_id`, shown where the row
  says "Accept interrupted". It reads the PaymentIntent, then:
  - intent not `succeeded`: nothing was taken. Release the claim back to `assigned` and say so.
  - an Order already carries this intent as its `payment_reference`: link the Result to it
    (`captured`, `order_id`, `final_amount`) and create nothing.
  - otherwise: create the Order from the Result, the same code path as accept, without a
    second capture.
  When it creates or links a paid Order, the customer gets the same order confirmation the
  accept step sends, once (not again on a second press, and not if accept already sent it).
  It is safe to press twice and writes one line on the Order timeline naming the Staff member.
- Cron, defence in depth: before expiring an `assigned` Result that has a hold, read the
  intent. If it is `succeeded`, do not expire, release or email; set it `accepted` so it shows
  in *To do*, and report it in the run summary.
- A one-off, read-only report (`scripts/`, run by the owner because it reads live Stripe):
  Results that are `assigned`, `expired` or `accepted` with no Order whose intent is
  `succeeded`. These are customers charged with no Order today. Fixing each is by hand.
- `docs/data-flows/purchases-to-inventory.md` and ADR 0067 say what "Accept interrupted"
  means and how it is finished.

## Acceptance
- Tests on the accept route: Order insert fails after capture, the Result is `accepted` with
  no `order_id` and is not `assigned`; capture itself fails, the Result is `assigned` as today.
- Tests on *Finish this Order*: each of the three branches; pressed twice makes one Order;
  a Paired build finishes both members; never calls capture.
- Cron test: an `assigned` Result past its hold whose intent is `succeeded` is not expired,
  gets no expiry email and no reminder, and appears in *To do*.
- Tab test: the finished Result is *Done*, and its Order is listed under *Custom builds*.
- Preview of the Result page with the button, on a fixture row.

## Not in this slice
- A refund from the Result page. Staff refund from the Order, as today.
- A `payment_intent.succeeded` webhook for Result holds: the cron check covers the same case
  without a second writer racing the accept request.
