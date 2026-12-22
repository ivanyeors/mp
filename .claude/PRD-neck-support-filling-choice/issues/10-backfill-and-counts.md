# Slice 10: Fill in the 39 recipes and settle the old counts

Type: HITL (the owner approves the values and the moment it is applied)
Parent: PRD `neck-support-filling-choice`
User stories covered: 1, 4
Owner review: **supabase/**, live data

## What to build

Written for decisions 6, 7A and 8A.

- A migration that:
  1. sets `usual_made_of_item_id` on the four neck supports (decision 6), only where null;
  2. sets `made_of_item_id` on `filling_template_placements` rows that hold a neck support and have none, from the usual filling of that Item. Selected by Item, never by template id;
  3. writes one `adjustment` row per neck support bringing its on hand to zero, computed when it runs, with `metadata.reason = 'neck_supports_not_counted'`, and only once.
- It does not touch `result_filling_placements`, `customer_pillows`, `order_items` or earlier ledger rows.
- A read-only before/after query for the owner: each recipe, its sizes, its neck support, and the filling it gets.
- Decision 7C: replace step 3 with paired rows moving the count to the named filling. Decision 8B: drop step 2. Decision 8C: replace step 2 with the owner's list, keyed by template id and re-checked against live first.

## Acceptance criteria

- [ ] SQL check (`scripts/check-*-sql.sh`) on a database seeded like live: 39 recipes filled, 0 not chosen, all four on hand at 0, and every filling's on hand unchanged.
- [ ] A recipe that already had a choice keeps it.
- [ ] Running it twice changes nothing the second time.
- [ ] Result, Pillow on record and Order rows are identical before and after (row counts and a checksum).
- [ ] The owner has seen the before/after list and said to apply it.

## Blocked by

- Slices 03, 06 and 08. Decisions 6, 7 and 8. Re-read the live counts just before applying: they move with every sale.
