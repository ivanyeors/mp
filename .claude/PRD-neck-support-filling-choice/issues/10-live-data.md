# Slice 10: Live data: take the product down, write off the counts

Type: HITL (the owner says when each part is applied)
Parent: PRD `neck-support-filling-choice`
User stories covered: 4, 7
Owner review: **supabase/**, live data

No recipe is filled in: decision 8 leaves the 39 (44 with the new defaults) "not chosen".

## Part A: the shop product (same day slice 06 is promoted)

1. Archive the product `cervical-neck-support` and switch off its 4 Variants. Settings → Products can do both; no SQL is needed. After slice 06, "Sync from Inventory" also archives it, but does not switch the Variants off.
2. Sync the bodies of the posts slice 06 edited in `data/blogs/` to `blog_posts` (`scripts/sync-blog-mdx-bodies.mjs`; it writes every post that differs, so run `--dry-run` first), so none links to the product, calls it an accessory or says it is charged:
   - `what-is-tech-neck-and-how-can-a-pillow-help-fix-it-in-singapore` (its link goes to Premium Mpillow)
   - `the-ultimate-guide-to-cervical-support-pillows-for-neck-pain-relief`
   - `which-mpillow-configuration-is-for-you`
   - `tailored-to-you-understanding-the-process-of-crafting-custom-made-pillows-for-better-sleep`
   - `what-is-the-best-pillow-for-neck-pain-in-singapore`
   - `ergonomic-pillow-vs-regular-pillow-is-it-worth-the-investment`
3. Edit the three live `faq_page_items` rows that still call it an accessory: `basic-vs-premium`, `what-premium-adds` and `cervical-support`. They override the code defaults in `lib/page-faq/defaults.ts`, so copy slice 06's wording from there.
4. Archive the product in the Stripe Dashboard (owner). Tidying only.

Keep: the Items, the product row (3 cancelled Orders point at its Variants) and all history.

## Part B: the counts (after slices 05 and 08 are promoted)

Migration: `supabase/migrations/20261222130000_neck_support_counts_written_off.sql`. It writes one `adjustment` row per neck support that is not at zero, bringing its on hand to zero. The amount is computed when it runs, with `metadata.reason = 'neck_supports_not_counted'`. Items are picked by category and name, as `isNeckSupportItem` does, retired ones included. It writes nothing else: on hand is only the sum of `inventory_transactions`, so every view follows. Check: `scripts/check-neck-support-write-off-sql.sh` (in CI).

Merging does not apply it. In this order:

1. Check that slices 05 and 08 are promoted, not only staged. Until slice 05 is live the counts move with every sale (size L last moved on 2026-12-22).
2. Check on live, read only, that no parts list holds a neck support. `product_buildable` and `bolster_buildable` still count one there, so at zero that pillow or bolster would show as out of stock. This must return no rows; if it returns any, stop and take those lines out in Configure first:

   ```sql
   select 'pillow' as kind, l.product_id::text as part_of, i.id, i.name, i.size
     from public.bom_lines l join public.items i on i.id = l.item_id
    where i.category = 'accessories' and i.name ~* 'cervical|neck support'
   union all
   select 'bolster', l.variant::text, i.id, i.name, i.size
     from public.bolster_bom_lines l join public.items i on i.id = l.item_id
    where i.category = 'accessories' and i.name ~* 'cervical|neck support';
   ```

3. Run the read-only list in the migration's header (between `BEFORE QUERY` and `END BEFORE QUERY`) on live and show it to the owner: on hand per size, and the stock value at cost that goes ($1,920 on 2026-12-22: XS 10, S 1, M 92, L 96). After is 0 for each.
4. The owner says to apply it. If that is not the same day as the list, run step 3 again.
5. Apply the file's SQL to live by hand (the Supabase connector's `apply_migration`, name `neck_support_counts_written_off`).
6. Run the list again: it returns no rows. Then read the new rows (`metadata->>'reason' = 'neck_supports_not_counted'`): one per line of step 3, each the opposite of its on hand.

## Acceptance criteria

- [ ] Part A on live, read only: product archived, 0 active Variants, and neither the sitemap nor the merchant feed lists it. The old address leads to Premium.
- [ ] Part A on live, read only: the six `blog_posts` bodies match `data/blogs/`, and the three `faq_page_items` rows match `lib/page-faq/defaults.ts`.
- [ ] Part B, SQL check (`scripts/check-*-sql.sh`) on a database seeded like live: all four at 0, every filling's and the Ear Comfort Pad's on hand unchanged, 4 new rows.
- [ ] Running part B twice adds nothing the second time.
- [ ] `filling_template_placements`, `result_filling_placements`, `customer_pillows` and `order_items` are identical before and after (row counts and a checksum).
- [ ] The owner has seen the before/after list and said to apply it.

## Blocked by

- Part A: slice 06. Part B: slices 05 and 08.
