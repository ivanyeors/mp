# Slice 04: Inventory: Stock out, the row, low stock, Telegram

Type: AFK
Parent: PRD `altered-fillings-made-when-used`, Solution 4 and 5
Owner review: stock; screenshots.

## What to build

- **Stock out follows the rule**, in `app/[lang]/settings/inventory/actions.ts`: a loose Stock out (`saveStockLines` / `sellPart`) and a Stock out from a recipe (`sellCart`, `templateBuildSaleRows`) of an altered filling write the sale row on the altered Item plus slice 01's `madeWhenUsedRows` for what its own count lacks, **in the same insert** as the sale rows. Several lines in one save share a base correctly (run `drawOnBases` once over the whole save, after the save's own Stock in lines are counted). The recipe path's unique index is one row per sale line × Item: check the conversion rows fit it, and tag them with the same `sale_id`.
- Stock in of an altered filling is unchanged (still converts, still refuses when the base is short). Opening stock unchanged.
- **The Inventory row** (`app/[lang]/settings/inventory/page.tsx`) of an altered filling shows its own count as today and, beside it, "Made from {base name} when used" with how many the base has on hand. In the part drawer, a Stock out of more than its own count shows what will be taken from the base before saving (the drawer already plans conversions for Stock in: `conversionPlan`).
- **Low stock**: an altered filling at or under its threshold, or at zero, is not flagged low or out while its base has pouches; it is flagged when the base is itself out. Check `item_thresholds` readers and `lib/inventory/part-category-low-stock.ts` (what a recipe can still build counts the base).
- **Telegram** (`app/api/telegram/webhook/route.ts`): a stock answer for an altered filling says its own count and what its base can give, in the page's words. A sale recorded through Telegram, if it writes the ledger, follows the same rule or is listed in your reply as not covered.
- `lib/ledger-writers.check.ts` and slice 01's conversion-writer list: updated only if a caller really is new.
- `docs/data-flows/inventory.md`: Stock out and the row as built.

## Acceptance criteria

Base 67 (6D S, 5 on hand), altered 110 (own 0), 73 (own 2).

- [ ] Loose Stock out of 1 × 110 writes sale −1 on 110, assemble +1 on 110, assemble −1 on 67, in one insert; 110 stays 0, 67 is 4.
- [ ] One save with Stock out 3 × 73 and 2 × 110: 73 ends 0, 110 ends 0, 67 drops 3.
- [ ] Stock out from a recipe holding 1 × 110 and 2 × 67, quantity 2: 67 drops 6 in total, 110 stays 0, no unique-index error.
- [ ] Stock in of 110 still converts and still refuses past the base.
- [ ] The row and the drawer read as described (screenshots, desktop and phone width).
- [ ] 110 at zero with 67 at 5 raises no low or out-of-stock flag; with 67 at 0 it does.
- [ ] Existing Inventory tests pass; a Neck support is still refused as before.

## Blocked by

Slice 01.
