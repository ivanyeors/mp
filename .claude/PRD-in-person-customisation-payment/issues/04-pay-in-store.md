# 04: Pay in-store

Parent: `../in-person-customisation-payment-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: 03. Money path: reviewer required.

## Build
- A second button **Pay in-store** on the Staff review step. It makes the Order (slice 02) with no Payment request email and redirects to the Order page, where **Mark as paid** (ADR 0056) settles it. Nothing is settled, deducted or emailed before that press.
- Once either button is pressed the review step is closed; pressing both cannot make two Orders (idempotent on the Result).
- The Result page shows *Awaiting payment* with a link to its Order.
- No points on this path.

## Acceptance
- Test: double press, or Pay then Pay in-store, yields one Order.
- Test: mark paid outside Stripe settles once, stamps a handover delivered, sends the receipt with invoice; a late link payment does not settle again.
- Preview screenshots: review step with both buttons, the Order page, the Result page.

## Built (branch `prd/in-person-customisation-payment/04-pay-in-store`)
- **Pay in-store** sits beside **Pay** on the Staff review step of both configurators. It posts `pay: "in_store"` to `/api/staff-orders/from-result` with the same fulfilment choice, then forgets the device's Result and goes to `/settings/orders/[id]`. The server already told the two apart: `in_store` sends no Payment request and returns no link. The `order_payment_links` row is still made, unsent, so the Order page can email the link later and Mark as paid accepts the Order.
- One Order per Result: a ref on the page lets only the first press through (either button). On the server, a press on a Result that already has its Order, or that loses to a concurrent press, gets `409` with the winning Order's `orderId`, so the device goes to that Order. It can lose at the Result's save (`submitResult` now answers `409` when the update matches no row or the insert hits the primary key, `resultWriteRefusal`) or at the `held → awaiting_payment` claim. While the Result is `held` with no Order yet, the loser re-reads it up to 8 times, 250 ms apart (`lib/staff-orders/waiting-order.ts`); if no Order appears it keeps its original error. Before, a concurrent loser got a 409 with no Order to go to.
- Once the Result is no longer a draft, the route adds `resultId` to any refusal (a submit failure after its own write, or a create failure), and the configurator then stops autosaving to it.
- The Result detail page's Order card shows *Awaiting payment*, a note that nothing is charged, deducted or emailed until the Order is paid, and a link to the Order (`components/results/awaiting-payment-note.tsx`).
- Slice 03's review notes: the mount check retries (3 tries, 5 s timeout each) before rotating, and keeps the stored Result when it is unreachable on a `hold_cancelled=1` return (`lib/configurator/stored-result-check.ts`); a skipped first-email save is no longer taken as saved; *Start a new customisation* keeps `partner` and `assist`; after an Order fails on a submitted Result the configurator stops autosaving to it (`CounterPayError.resultSubmitted`, tested by a second Pay that writes nothing).
- Left: the Order page's Linked result card labels an `awaiting_payment` Result "Released" (it reads `is_final`), and shows *Mark as shipped* on an unpaid Order (refused by the server). Both predate this slice.
