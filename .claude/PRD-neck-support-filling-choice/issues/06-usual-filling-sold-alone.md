# Slice 06: Usual filling, and neck supports sold on their own

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 7
Owner review: **money** (`lib/shop/price-sync.ts`, staff orders), **supabase/**

## What to build

Written for decision 5A.

- Migration: `items.usual_made_of_item_id` with its check, and `variant_stock` re-created so an Item with one reports that filling's on hand. Start from the definition on live, and keep its security options and grants.
- Inventory page: a **Usual filling** picker on each neck support size, needing `inventory-edit`. The server accepts only a neck support and an active filling.
- One resolver fills `made_of_item_id` with the usual filling on any neck-support line that has none, just before stock and cost are worked out. It covers shop Variants, Add-on lines, staff order lines, in-store parts (`sellCart`, `sellPart`) and recipes not chosen yet. With no usual filling set, behaviour is slice 05's.
- `resolveVariantCost` includes the usual filling's cost. Changing the usual filling reprices the product's cost the way a Costings save does.
- The picker's second ring marks the usual filling "usual", not selected.
- Update `docs/data-flows/inventory.md`.

If 5B: also let Staff set the filling on an Add-on line at Result detail, stored on the line. If 5C: take the product out of the shop and drop it from Add-ons; only the recipe fallback remains.

## Files

`supabase/migrations/`, `lib/ecommerce/{inventory-deduction,order-line-cost}.ts`, `lib/results/assigned-build.ts`, `app/api/results/[id]/assign/route.ts`, `lib/staff-orders/{quote,builds,result-lines}.ts`, `lib/shop/price-sync.ts`, `app/[lang]/settings/inventory/{page.tsx,actions.ts}`

## Acceptance criteria

- [ ] With 62's usual filling = 60: a shop sale, an Add-on on a Result, a staff order line and an in-store part each write to 60 and never to 62 (one test per path).
- [ ] A choice saved on the piece wins over the usual filling (test with the two different).
- [ ] SQL check (`scripts/check-*-sql.sh`, as the other migrations have): `variant_stock` for the M Variant equals 60's on hand. An Ear Comfort Pad, a pillow and a bolster Variant read the same as before.
- [ ] Unset: every path behaves as after slice 05 (test).
- [ ] The Add-on's and the Variant's price are unchanged (test).
- [ ] Setting a non-filling, or setting one on another accessory, is refused; a view-only role gets refused (tests).
- [ ] The Order still names the line "Cervical Neck Support" (test).
- [ ] Screenshots: Inventory picker, and the shop product page in stock and out of stock.
- [ ] `reviewer` verdict recorded.

## Blocked by

- Slice 05. Decision 5. Its migration must be on live before this is promoted.
