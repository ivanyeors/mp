# Slice 05: Stock and COGS follow the chosen filling

Type: AFK
Parent: PRD `neck-support-filling-choice`, "Stock and COGS" and "When nobody has chosen"
User stories covered: 4, 6
Owner review: **money** (COGS and stock)

## What to build

Decisions 3 (cover and sewing + filling) and 4 (one pouch).

- One resolver turns build lines into stock lines: `stockItemId(line)` for each, and an unanswered neck support is dropped. It never falls back to the neck support's own Item. `resultSaleRows` and `buildSaleDeductionTransactions` use it. Result rows keep `role` and add `made_into_item_id` to `metadata`.
- `findStockShortages` and `buildShortage` use the same resolver, total by filling, and name the filling. An unanswered neck support is never short.
- Costs: `assembleBuild` and `buildLinesCost` add the filling's cost and the neck support's own. Unanswered: the neck support's own only.
- A sale that drops one writes a line on the Order's timeline: "Neck support M: filling not chosen. No filling was taken from stock." It never blocks a payment or flags the Order as failed.
- `composedDefaults` clears a recipe's choice on the default pack: with no customer answer it is only a suggestion. (The shop cart is the same: owner, 2026-12-22, "nothing should change here".)
- **In-store Stock out from a recipe asks.** The Stock out drawer shows the question for each neck support in the chosen mix, the recipe's filling as the suggestion. `sellCart`'s `builds[]` carries the answers. The server refuses a build without them. `templateBuildSaleRows` resolves, then sums, then inserts, because the unique index allows one row per sale line × Item.
- **Restock** never writes a row on a neck-support Item. A Result restock skips such rows from old sales; a Variant-line restock uses the resolver.
- Pouches per neck support is one named constant.
- Update `docs/data-flows/purchases-to-inventory.md`, ADR 0057 and ADR 0075.

## Files

`lib/ecommerce/{inventory-deduction,restock-order,order-cost,order-line-cost,order-stock}.ts`, `lib/build-assembly/index.ts`, `lib/results/assigned-build.ts`, `app/api/results/[id]/assign/route.ts` (shortage), `lib/staff-orders/builds.ts` (shortage), `lib/inventory/template-sale-lines.ts`, `app/[lang]/settings/inventory/{actions.ts,page.tsx}` (Stock out from a recipe only)

## Acceptance criteria

Tests use neck support 62 (cost 4, stock 0) and filling 60 (cost 1.60, stock 3).

- [ ] Paying for a Result with that neck support writes −1 on 60 and nothing on 62.
- [ ] Assign succeeds with 62 at zero stock. It refuses when 60 is short, naming the filling.
- [ ] 3 loose pouches of 60 plus one neck support made of 60 is a shortage of 1.
- [ ] COGS for the neck support is 5.60, on the assign, staff order and cart paths.
- [ ] Unanswered: payment succeeds, no row on 60 or 62, cost 4, and the timeline line is there (test for a Result, and for a cart pillow using the default recipe, whose own choice is not used).
- [ ] Stock out of a recipe holding 3 of 60 and one neck support answered with 60 writes one row of −4 on 60. Without an answer it is refused and writes nothing.
- [ ] Restocking a Result Order sold before this change puts back its fillings and nothing on 62; one sold after puts back 60.
- [ ] Delivering the payment webhook twice still takes stock once (existing test).
- [ ] No price or total changes (existing tests untouched).
- [ ] `ledger-writers.check.ts` passes with no new writer. Screenshot of the Stock out question. `reviewer` verdict recorded.

## Blocked by

- Slice 02.
- **Release:** not before slice 04. Until Staff must answer, every unanswered pillow sold would take no pouch from stock, unrecorded.
- **Release:** enter the owner's four cover-and-sewing costs when this is promoted, or COGS counts the filling twice (PRD, "Release order").
