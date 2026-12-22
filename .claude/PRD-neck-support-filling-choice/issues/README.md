# Neck support made of a chosen filling: Vertical Slices (Issues)

Breakdown of the PRD (`../neck-support-filling-choice-prd.md`). Decision numbers refer to its "Open decisions". Published locally.

**Triage:** 01, 02 and 09 can start now. The rest wait for the decisions named.

## Slices

| # | Title | Type | Blocked by | Decisions | User stories | Owner review | Status |
|---|-------|------|------------|-----------|--------------|--------------|--------|
| 01 | Column, core rules, ADR, glossary | AFK | none | none | 9 | **supabase/** | todo |
| 02 | Carry the choice through every read and write | AFK | 01 | none | 9 | **money** | todo |
| 03 | Ask for the filling in the picker; Configure templates | AFK | 02 | 1 (only if C) | 1, 5 | code | todo |
| 04 | Ask on a customer's pillow: assist, Result, Re-adjust, staff order | AFK | 03 | 1, 2 | 2, 5 | **money** | todo |
| 05 | Stock and COGS follow the chosen filling | AFK | 02 | 3, 4 | 4, 6 | **money** | todo |
| 06 | Usual filling, and neck supports sold on their own | AFK | 05 | 5 | 7 | **money**, **supabase/** | todo |
| 07 | Costings shows the filling's cost | AFK | 05 | 3 | 6 | **money** | todo |
| 08 | Inventory stops counting neck supports | AFK | 06 | 7 | 4 | code | todo |
| 09 | Orders, Profile and pillow sheet name the filling | AFK | 02 | none | 3, 8 | code | todo |
| 10 | Fill in the 39 recipes and settle the old counts | HITL | 03, 06, 08 | 6, 7, 8 | 1, 4 | **supabase/**, live data | todo |
| 11 | Staging sign-off and release | HITL | 04–10 | all | all | n/a | todo |

"money" slices match `.claude/rules/money.md` (`lib/costings/**`, `lib/staff-orders/**`, `app/api/results/hold/**`, `lib/ecommerce/order-stock.ts`, `lib/shop/price-sync.ts`, `app/*/settings/costings/**`). Slice 05 is treated as money because it sets COGS and takes stock, although `inventory-deduction.ts` is not itself listed. Each gets the `reviewer` subagent.

## Build order

- Wave 1: 01.
- Wave 2: 02.
- Wave 3, in parallel: 03, 05, 09.
- Wave 4, in parallel: 04 (after 03), 06 and 07 (after 05). 04 and 06 both touch `lib/staff-orders/builds.ts`; 04 owns validation there, 06 only stock.
- Wave 5: 08, then 10, then 11.

```mermaid
graph TD
  s01[01 Column and core] --> s02[02 Carry the choice]
  s02 --> s03[03 Picker and templates]
  s02 --> s05[05 Stock and COGS]
  s02 --> s09[09 Orders and customer]
  s03 --> s04[04 Customer pillows]
  s05 --> s06[06 Usual filling]
  s05 --> s07[07 Costings]
  s06 --> s08[08 Inventory]
  s03 --> s10[10 Backfill]
  s06 --> s10
  s08 --> s10
  s04 --> s11[11 Sign-off]
  s07 --> s11
  s09 --> s11
  s10 --> s11
```

## Rules for every slice

- No slice writes to the live database. Migrations are committed, and applied by hand on the owner's word.
- 01's migration must be live before a build with 02 is promoted; 06's before a build with 06.
- `item_id` is what the piece is; `made_of_item_id` is what it is filled with. Only `stockItemId()` turns one into the other.
- Show each new check failing on the old code first.
