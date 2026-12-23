# Slice 11: Staging sign-off and release

Type: HITL
Parent: PRD `neck-support-filling-choice`

## What to do

stage.mpillow.com reads the **live** database and live Stripe. Look there; do the write steps on the preview or a branch database.

1. Check on live, by migration name, that slice 01's migration is applied before promoting slice 02. The recorded versions differ from the file names.
2. Promote in this order: 02, then 03 with 04, then 05 (or 03, 04 and 05 together), then 07, 08 and 09. Slice 06 can go at any time.
3. Nothing to enter for the neck support's own cost: the owner said on 2026-12-23 that the four live costs (XS 3, S 10, M 10, L 10) are the cover-and-sewing costs, without the filling.
4. Do slice 10 part A with slice 06, and part B after slices 05 and 08.
5. Re-count Results that are held or assigned with no Order and an unanswered neck support (3 archived ones on 2026-12-22), and tell the owner which need an answer.

## Acceptance criteria

- [ ] Configure: placing a neck support of each size asks for a filling, on a desktop and a phone.
- [ ] A recipe that names a filling is loaded for two test customers. Both times it asks, with that filling suggested, and will not save until answered.
- [ ] One test pillow, answered with a **different** filling from the recipe's, goes through assist → assign → paid → Order. That filling drops by one, no neck-support row is written, COGS matches Costings, and the pillow keeps its recipe's name.
- [ ] A neck support cannot be bought alone: shop, saved cart, Add-ons, Create order, Stock out. The old page leads to Premium.
- [ ] Inventory shows no neck-support count.
- [ ] An Order from before the change opens and reads correctly.
- [ ] The owner signs off, then promotes.

## Blocked by

- Slices 02 to 10.
