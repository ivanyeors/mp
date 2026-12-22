# Slice 10: Live data: take the product down, write off the counts

Type: HITL (the owner says when each part is applied)
Parent: PRD `neck-support-filling-choice`
User stories covered: 4, 7
Owner review: **supabase/**, live data

No recipe is filled in: decision 8 leaves the 39 (44 with the new defaults) "not chosen".

## Part A: the shop product (same day slice 06 is promoted)

1. Archive the product `cervical-neck-support` and switch off its 4 Variants. Settings → Products can do both; no SQL is needed. After slice 06, "Sync from Inventory" also archives it, but does not switch the Variants off.
2. Edit the blog post `what-is-tech-neck-and-how-can-a-pillow-help-fix-it-in-singapore`, so its link goes to Premium Mpillow.
3. Archive the product in the Stripe Dashboard (owner). Tidying only.

Keep: the Items, the product row (3 cancelled Orders point at its Variants) and all history.

## Part B: the counts (after slices 05 and 08 are promoted)

A migration that writes one `adjustment` row per neck support, bringing its on hand to zero. The amount is computed when it runs, with `metadata.reason = 'neck_supports_not_counted'`, and it does nothing when the count is already zero. Items are picked by category and name, as `isNeckSupportItem` does. It writes nothing else.

Give the owner a read-only before/after list first: on hand per size, and the stock value at cost that goes ($1,920 on 2026-12-22). Re-read it just before applying: until slice 05 is live the counts move with every sale (size L last moved on 2026-12-22).

## Acceptance criteria

- [ ] Part A on live, read only: product archived, 0 active Variants, and neither the sitemap nor the merchant feed lists it. The old address leads to Premium.
- [ ] Part B, SQL check (`scripts/check-*-sql.sh`) on a database seeded like live: all four at 0, every filling's and the Ear Comfort Pad's on hand unchanged, 4 new rows.
- [ ] Running part B twice adds nothing the second time.
- [ ] `filling_template_placements`, `result_filling_placements`, `customer_pillows` and `order_items` are identical before and after (row counts and a checksum).
- [ ] The owner has seen the before/after list and said to apply it.

## Blocked by

- Part A: slice 06. Part B: slices 05 and 08.
