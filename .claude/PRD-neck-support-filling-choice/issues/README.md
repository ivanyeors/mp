# Neck support made of a chosen filling: Vertical Slices (Issues)

Breakdown of the PRD (`../neck-support-filling-choice-prd.md`). The owner's eight decisions of 2026-12-22 are in it. Published locally.

**Triage (2026-12-22):** 01 to 09 are built, reviewed and merged into `claude/neck-support-filling-choice`. 10 part B's migration and check are built and merged; it is not applied. Slice 01's migration is on live. Left for the owner: 10 part A, applying 10 part B after promotion, and 11.

## Slices

| # | Title | Type | Blocked by | User stories | Owner review | Status |
|---|-------|------|------------|--------------|--------------|--------|
| 01 | Column, core rules, ADR, glossary | AFK | none | 9 | **supabase/** | done |
| 02 | Carry the choice through every read and write | AFK | 01 | 9 | **money** | done |
| 03 | Ask for the filling in the picker; Configure templates | AFK | 02 | 1, 5 | code | done |
| 04 | Ask every time on a customer's pillow | AFK | 03 | 2, 5 | **money** | done |
| 05 | Stock and COGS follow the chosen filling | AFK | 02 | 4, 6 | **money** | done |
| 06 | A neck support is no longer sold on its own | AFK | none | 7 | **money** | done |
| 07 | Costings shows the filling's cost | AFK | 05 | 6 | **money** | done |
| 08 | Inventory stops counting neck supports | AFK | 05, 06 | 4 | code | done |
| 09 | Orders, Profile and pillow sheet name the filling | AFK | 02 | 3, 8 | code | done |
| 10 | Live data: take the product down, write off the counts | HITL | A: 06. B: 05, 08 | 4, 7 | **supabase/**, live data | B built, not applied; A todo |
| 11 | Staging sign-off and release | HITL | 02–10 | all | n/a | todo |

"money" slices match `.claude/rules/money.md`: 02 and 04 (`app/api/results/hold/**`, `lib/staff-orders/**`), 06 (those, `app/api/shop/checkout/**` and `app/api/shop/products/*/variants/**`), 07 (`lib/costings/**`, `app/*/settings/costings/**`, `lib/shop/price-sync.ts`), 05 (`lib/staff-orders/**`, `lib/ecommerce/order-stock.ts`). 05 would count anyway: it sets COGS and takes stock, although `inventory-deduction.ts` is not listed. Each gets the `reviewer` subagent. 08 and 09 touch no price or payment; 09 edits only names in `lib/staff-orders/builds.ts`, so it matches the rule's path and gets the reviewer too.

## Build order

- Wave 1, in parallel: 01 and 06.
- Wave 2: 02.
- Wave 3, in parallel: 03, 05, 09.
- Wave 4, in parallel: 04 (after 03), 07 (after 05), 08 (after 05 and 06).
- Live steps: 10 part A when 06 is promoted, 10 part B after 05 and 08. Then 11.

Shared files: 02 and 06 both edit `hold/submit.ts`, `reconfigure` and `reorder.ts`. 04, 05 and 09 all edit `lib/staff-orders/builds.ts`: 04 owns validation, 05 stock, 09 names. 04 and 05 both edit `assign/route.ts`: 04 validation, 05 shortages. The second to merge rebases.

```mermaid
graph TD
  s01[01 Column and core] --> s02[02 Carry the choice]
  s02 --> s03[03 Picker and templates]
  s02 --> s05[05 Stock and COGS]
  s02 --> s09[09 Orders and customer]
  s03 --> s04[04 Ask every time]
  s05 --> s07[07 Costings]
  s05 --> s08[08 Inventory]
  s06[06 Not sold alone] --> s08
  s06 --> s10a[10A Product down]
  s08 --> s10b[10B Counts to zero]
  s04 --> s11[11 Sign-off]
  s07 --> s11
  s09 --> s11
  s10a --> s11
  s10b --> s11
```

## Rules for every slice

- No slice writes to the live database. Migrations are committed, and applied by hand on the owner's word.
- 01's migration must be on live before any build with slice 01 is merged to `main`: staged builds read the live database, and slice 01 already writes the column (PRD, "Release order").
- Promotion order differs from build order: 03 and 04 go together, and 05 never before 04 (PRD, "Release order").
- The four cover-and-sewing costs are entered when 05 is promoted, or COGS counts the filling twice.
- `item_id` is what the piece is; `made_of_item_id` is what it is filled with. Only `stockItemId()` turns one into the other.
- A recipe's filling is a suggestion for a customer's pillow, never the answer.
- Show each new check failing on the old code first.
