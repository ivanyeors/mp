# Slice 01: The rule, its model check, ADR and glossary

Type: AFK
Parent: PRD `altered-fillings-made-when-used`, "Decisions" and "Rules for the build"
Owner review: stock (no price changes)

## What to build

Pure code and records only. No route, action, screen or migration changes here; slices 02 to 04 use what this one exports.

- In `lib/inventory/alteration-stock.ts`, one pure function for the rule (decisions 1, 3, 6). Suggested shape, rename if the file's style calls for it:

  ```ts
  drawOnBases(
    needs: ReadonlyMap<number, number>,          // pieces needed per Item, already totalled
    onHand: (itemId: number) => number,
    baseOf: (itemId: number) => number | null,   // null: not an altered filling
  ): {
    fromOwn: Map<number, number>;                // altered Item → pieces taken from its own count
    made: Array<{ itemId: number; baseId: number; quantity: number }>;  // made from the base when used
    onShelf: Map<number, number>;                // what each counted Item must have on hand
  }
  ```

  For an altered Item needing `n` with `h` on hand: `fromOwn = min(n, max(0, h))`, `made = n − fromOwn`. `onShelf` holds `fromOwn` for the altered Item (left out when zero) and, for a base, its own need plus everything made from it. A plain Item's need passes through. Comparing `onShelf` with on hand is the whole shortage rule.
- `madeWhenUsedRows(...)`: the `assemble` pair for each `made` entry, `+q` on the altered Item (`metadata.converted_from_item_id`) and `−q × BASE_POUCHES_PER_PIECE` on the base (`metadata.converted_to_item_id`), both with `metadata.made_when_used: true`, merged with whatever metadata the caller passes (an order id, a sale id).
- `lib/inventory/alteration-bases.ts`: `loadAlterationBases(admin, itemIds)` → `Map<alteredItemId, baseItemId>` for the filling Items among `itemIds` that have a base (use `alterationBaseId`). One query, like `loadNeckSupports`.
- Extend the model in `alteration-stock.check.ts`: a sale of an altered filling now makes what its own count lacks. Keep every invariant that still holds (pouches across a base and its alterations change only by receipts and sales; conversions net to zero; whole pieces). Replace the last assertion ("only an Inventory stock in may convert") with what is true now: a **return never converts**, and outside this file the only writers of a conversion are the Inventory actions file and `deduct_order_stock` (slice 02 and 04 will add their callers; state the allowed list so they only have to add to it).
- ADR `docs/adr/0076-…` (next free number, add it to `docs/adr/README.md`): the six decisions from the PRD, the options rejected (never count an altered filling at all; write the sale row on the base with `made_into_item_id`; a wider meaning for `inventory_balances.on_hand`), and the consequence that the migration goes on live first.
- `CONTEXT.md`: define **Altered filling** and **Base** (or amend where they are), and correct the Neck support entry's aside "calling it an alteration (that is stocked in ready-made)".
- `docs/data-flows/inventory.md`: the "Altered fillings" paragraph says what is true after slices 02 to 04, marked as coming where it is not built yet.

## Acceptance criteria

Cases use base 67 and altered 110 (Home), 73 (Fold), 72 (Corner), all of base 67.

- [ ] Need 1 of 110, on hand 0, base 5 → `fromOwn` empty, `made` [110 from 67 × 1], `onShelf` {67: 1}.
- [ ] Need 3 of 73 with 2 on hand, base 5 → `fromOwn` {73: 2}, `made` 1, `onShelf` {73: 2, 67: 1}.
- [ ] Need 3 of 67, 1 of 110, 2 of 73, 2 of 72, all altered counts 0 → `onShelf` {67: 8}; with base on hand 7 that is a shortage of 1 on 67.
- [ ] An altered count below zero is read as zero: need 1 of 110 at −4 → `made` 1, not 5.
- [ ] A plain Item, a cover with a stray `alteration_of_item_id`, and an Item with no need are passed through or left out unchanged.
- [ ] `madeWhenUsedRows` for `made` 2 gives exactly two rows that sum to zero, reason `assemble`, both tagged `made_when_used`.
- [ ] `pnpm checks` and the tests for this folder pass; `alteration-stock.check.ts` explores sales of altered fillings and still prints its ok line.
- [ ] No file outside `lib/inventory/`, `docs/` and `CONTEXT.md` changes.

## Blocked by

Nothing.
