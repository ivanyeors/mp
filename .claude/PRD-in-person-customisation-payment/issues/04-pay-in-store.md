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
