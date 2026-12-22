# Slice 05: Stock and COGS follow the chosen filling

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 4, 6
Owner review: **money** (COGS and stock)

## What to build

Written for decisions 3A (or 3B, the same code) and 4A.

- `resultSaleRows` and `buildSaleDeductionTransactions` write the row on `stockItemId(line)`. Result rows keep `role` and add `made_into_item_id` to `metadata`.
- `findStockShortages` and `buildShortage` total by `stockItemId` and name the filling.
- `templateBuildSaleRows` in `inventory/actions.ts`: resolve, then sum, then insert.
- A Variant-line restock resolves the same way. A Result restock already reverses its own sale rows and needs no change.
- Costs: `assembleBuild` and `buildLinesCost` add both costs for a line with `made_of_item_id`.
- With no choice, stock and cost use the neck support itself, as today. Slice 06 changes that fallback.
- Pouches per neck support is one named constant.
- Update `docs/data-flows/purchases-to-inventory.md`.

## Files

`lib/ecommerce/{inventory-deduction,restock-order,order-cost,order-line-cost}.ts`, `lib/build-assembly/index.ts`, `lib/results/assigned-build.ts`, `app/api/results/[id]/assign/route.ts`, `lib/staff-orders/builds.ts`, `lib/inventory/template-sale-lines.ts`, `app/[lang]/settings/inventory/actions.ts`

## Acceptance criteria

Tests use neck support 62 (cost 4, stock 0) and filling 60 (cost 1.60, stock 3).

- [ ] Paying for a Result with that neck support writes −1 on 60 and nothing on 62.
- [ ] Assign succeeds with 62 at zero stock. It refuses when 60 is short, naming the filling.
- [ ] 3 loose pouches of 60 plus one neck support made of 60 is a shortage of 1.
- [ ] In-store Stock out of a recipe holding both writes one row of −4 on 60 for that sale line.
- [ ] COGS for the neck support is 5.60, on the assign path, the staff order path and the cart path.
- [ ] No choice: the row is on 62 and the cost is 4, exactly as before.
- [ ] Restocking a Result Order sold before this change puts back 62; one sold after puts back 60.
- [ ] Delivering the payment webhook twice still takes stock once (existing test).
- [ ] No price or total changes (existing tests untouched).
- [ ] `ledger-writers.check.ts` passes with no new writer. `reviewer` verdict recorded.

## Blocked by

- Slice 02. Decisions 3 and 4. If 3C, the filling's cost is not added and the neck support's alone counts.
