# In-person customisation payment: slices

Breakdown of `../in-person-customisation-payment-prd.md`. Every slice touches money paths: owner
review and the `reviewer` subagent on each.

| # | Title | Status | Blocked by | Done when |
|---|-------|--------|------------|-----------|
| 01 | Glossary and ADR 0066: a Staff-device customisation is paid in full at the counter; amend ADR 0002, 0056, 0057 | not started | none | `CONTEXT.md` and the ADR say who gets a hold and who does not; owner has read it |
| 02 | Result to unpaid Order: `createOrderFromResult` builds a Staff order from a Staff-device Result (build snapshot, cover and case, add-ons, service lines, discount, shipping, paired lines, `result_id`), and settlement runs every step `accept` runs | not started | 01 | Tests: the quote equals the Result's price; one test per `accept` step on the new path; a statechart of Result × Order shows no state where both a hold and this Order exist, and a cancelled Order frees the Result |
| 03 | **Pay** (renamed from *Proceed*) on a Staff device: makes the Order, emails the Payment link, shows its QR in a dialog that turns to *Paid* by itself; the customer's pay page shows payment confirmed and that the invoice was emailed, with a link to it; *Send to customer's phone* and the card-on-device hold are removed for Staff | not started | 02 | Test: a Staff request never creates a manual-capture PaymentIntent; a guest and a partner request still do. Preview screenshots of the review step, the dialog and the customer's paid page, desktop and phone |
| 04 | **Pay in-store**: makes the Order with no link and redirects to its Order page; *Mark as paid* settles it; the Result shows *Awaiting payment* with a link to the Order | not started | 02 | Test: mark paid outside Stripe settles once and stamps a handover delivered; a second mark or a late link payment does not settle again. Preview screenshots |
| 06 | *Use points* on the Staff review step: the shop checkout's allowance rules, points taken when the Order is paid and released when it is cancelled or expires | not started | 02 | Test: total with points equals the shop checkout's for the same basket; points are taken once on either button and returned on cancel |
| 05 | Sign-off in the shop: one real customisation each way on staging, a handset scanning the QR, the printed PayNow QR | not started (HITL) | 03, 04, 06 | Owner signs the runbook |

## Later

- Card reader as a third way to pay (PRD `in-store-counter-payments`).
