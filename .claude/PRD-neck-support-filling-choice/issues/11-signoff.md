# Slice 11: Staging sign-off and release

Type: HITL
Parent: PRD `neck-support-filling-choice`

## What to do

stage.mpillow.com reads the **live** database and live Stripe. Look there; do the write steps on the preview or a branch database.

1. Check on live, by migration name, that 01's and 06's migrations are applied before promoting. The recorded versions differ from the file names.
2. Enter decision 3's four cover-and-sewing costs in Costings when promoting. Until then COGS counts the filling twice.
3. Answer the neck-support filling on the held Results (3 on 2026-12-22; re-count).

## Acceptance criteria

- [ ] Configure: placing a neck support of each size asks for a filling, on a desktop and a phone.
- [ ] One test pillow goes through assist → assign → paid → Order. The chosen filling drops by one, no neck-support row is written, and COGS matches Costings.
- [ ] The shop product page shows the usual filling's availability, and its price has not changed.
- [ ] Inventory shows no neck-support count.
- [ ] An Order from before the change opens and reads correctly.
- [ ] The owner signs off, then promotes.

## Blocked by

- Slices 04 to 10.
