# In-person customisation payment: slices

Breakdown of `../in-person-customisation-payment-prd.md`. Every slice touches money paths: owner
review and the `reviewer` subagent on each.

| # | Title | Status | Blocked by | Done when |
|---|-------|--------|------------|-----------|
| 01 | Glossary and ADR 0066: a Staff-device customisation is paid in full at the counter; amend ADR 0002, 0056, 0057 | done (#597) | none | `CONTEXT.md` and the ADR say who gets a hold and who does not; owner has read it |
| 02 | Result to unpaid Order: `createOrderFromResult` builds a Staff order from a Staff-device Result (build snapshot, cover and case, add-ons, service lines, discount, shipping, paired lines, `result_id`), and settlement runs every step `accept` runs | done (#600) | 01 | Tests: the quote equals the Result's price; one test per `accept` step on the new path; a statechart of Result × Order shows no state where both a hold and this Order exist, and a cancelled Order frees the Result |
| 03 | **Pay** (renamed from *Proceed*) on a Staff device: makes the Order, emails the Payment link, shows its QR in a dialog that turns to *Paid* by itself; the customer's pay page shows payment confirmed, the order summary and that the invoice was emailed; *Send to customer's phone* and the card-on-device hold are removed for Staff | done (#601) | 02 | Test: a Staff request never creates a manual-capture PaymentIntent; a guest and a partner request still do. Preview screenshots of the review step, the dialog and the customer's paid page, desktop and phone |
| 04 | **Pay in-store**: makes the Order with no link and redirects to its Order page; *Mark as paid* settles it; the Result shows *Awaiting payment* with a link to the Order | done (#604, #605) | 02 | Test: mark paid outside Stripe settles once and stamps a handover delivered; a second mark or a late link payment does not settle again. Preview screenshots |
| 06 | Points on the pay page: sign-in prompt shown only when there is something to spend, inline sign-in, *Skip and pay*, same-Customer rule, shop rules, total recomputed and open Checkout expired, release on cancel and expiry, sweep skips a live link, terms updated | done (#606) | 03 | Tests: total with points equals the shop checkout's; another account is refused; a Checkout opened before points cannot settle at the old amount; points return on cancel; no prompt for a Customer with nothing to spend. Preview screenshots on a phone |
| 07 | The buyer is the typed email: a Staff-device customisation takes its Customer from the email, not the device login; the review step shows the email | done (#598) | none | Test: Staff signed in with their own Customer record and another email typed gives that email's Customer; their own email typed gives theirs |
| 08 | Invoice PDF: generator, attached to the payment receipt email, linked from the paid pay page, *Send invoice* on the Customer detail page | done (#599) | none | Test: the PDF's lines and total equal the Order's, points and discount included. The rendered PDF read as an image, and sent to the owner |
| 05 | Sign-off in the shop: one real customisation each way on staging, a handset scanning the QR, the printed PayNow QR | signed off (owner, 2026-12-17) | 03, 04, 06, 07, 08 | Owner signs the runbook |

## Later

- Card reader as a third way to pay (PRD `in-store-counter-payments`).
