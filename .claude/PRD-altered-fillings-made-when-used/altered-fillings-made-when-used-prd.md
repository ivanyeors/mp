# PRD: An altered filling is made from its base when it is used

Status: Built (slices 01 to 04, 2026-12-23), not yet on live. The six calls under "Decisions" were made from the owner's brief and are listed for the owner to overrule.
Source: Owner, 2026-12-23: "for all alteration fillings. We do not necessarily need to add in any stock. Although we can, we do not need to do so. And if there is any customisation purchase with alterations, it will just 'count' the alteration filling and deduct it from the derive[d] fillings."
ADR: `docs/adr/0076-…` (written by slice 01; take the next free number)
Builds on: migration `0021_item_alterations.sql`, `lib/inventory/alteration-stock.ts`, ADR 0075 (`toStockLines`), `20261223100000_deduct_order_stock.sql`

## Problem Statement

An **altered filling** (6D Fold, 6D Corner, 6D Home, 6D Chamfer…) is a plain pouch that someone has reshaped. `items.alteration_of_item_id` names the plain pouch it is made from, its **base**. Today the only way an altered filling gets a count is Stock in, which converts base pouches ahead of time (`+n` altered, `−n` base, two `assemble` rows). A sale then takes the altered filling's own count and nothing else.

So an altered filling nobody has stocked in reads zero, whatever is on the shelf:

- Save assignment, the shop's pillow check and a Staff order build all refuse a pillow that uses it ("Insufficient stock"), while hundreds of base pouches are on hand.
- Where a sale is let through anyway, the altered count goes below zero and the base never drops, so the base reads too high.
- The ten default recipes from the material chart (2026-12-22) all use 6D Home, 6D+ Home or 6D Chamfer, which have never been stocked in. Staff would have to convert pouches in Inventory before every such pillow, for a number nobody needs.

The owner does not want to keep those counts. In the workshop the pouch is altered when the pillow is built.

## Live data (read-only, 2026-12-23)

| Altered filling | Base | Own on hand | Base on hand |
|---|---|---|---|
| 3D Round S (70) | 3D S (69) | 0 | 105 |
| 6D Corner S (72) | 6D S (67) | 26 | 241 |
| 6D Fold S (73) | 6D S (67) | 31 | 241 |
| 6D Home S (110) | 6D S (67) | 0 | 241 |
| 6D+ Home S (111) | 6D+ S (60) | 0 | 1797 |
| 6D Chamfer L (112) | 6D L (55) | 0 | 36 |
| 7D L (94) | 6D+ L (57) | 52 | 1478 |
| 6D+ Long - 200g L (98, retired) | 6D+ L (57) | 0 | 1478 |

No base is itself an altered filling. 7D XL (113) has no base and 99 on hand; it stays a plain counted filling.

## Decisions

1. **Its own count first, then the base.** A use of `n` altered pouches takes what the altered filling has on hand, and the rest is made from the base at that moment. Stock in ahead of time stays possible and is never required ("although we can, we do not need to").
2. **Every altered filling**, old and new: any filling Item with a base. Nothing is switched on per Item.
3. **One base pouch per altered piece**, as fixed on 2026-12-20 (`BASE_POUCHES_PER_PIECE`).
4. **The altered filling is what is counted as sold.** The sale row stays on the altered Item, so its history shows every one used. The part made from the base is a conversion written with it: `+k` altered, `−k` base, `assemble`, tagged as made when used. The altered count therefore never goes below zero because of this, and on hand stays the plain sum of the ledger everywhere.
5. **A restock puts it back on the altered filling's own count**, as today. It is already reshaped; the next use takes it first. No conversion is undone.
6. **Short is short of the base.** A check that refuses today still refuses, but only when the altered filling's own count plus what its base can spare is not enough. The base is shared: its own use and every altered filling made from it in the same build come out of one number. Stock may still go below zero where it can today (`stock-can-go-negative.check.ts`).

## Solution

From Staff's side:

1. A pillow whose recipe uses 6D Home S saves, assigns and sells with 6D Home S at zero, as long as 6D S has a pouch for it.
2. After the sale, Inventory shows 6D S one lower, and 6D Home S still at zero with one more in its history (made 1, sold 1).
3. When 6D Fold S has 31 of its own, the next 31 uses come from those; the 32nd comes from 6D S.
4. Inventory shows an altered filling as its own count and, beside it, that it is made from its base when used and how many the base can still give. Zero of its own is not "out of stock" while the base has pouches.
5. Stock out in Inventory (loose, or from a recipe) follows the same rule.
6. When neither has enough, the refusal names the base and the altered filling.

## Rules for the build

- **One pure function owns the rule** (slice 01), in `lib/inventory/alteration-stock.ts`: needs per Item + on hand per Item + base per Item → what comes from each Item's own count and what is made from each base. Every check before a sale and the Inventory Stock out use it. The Order sale applies the same rule inside `deduct_order_stock`, in the claim's transaction, under a lock per altered Item, so two Orders cannot both take the last ready-made pouch. A check proves the SQL and the pure function agree on the same cases.
- **Made when used = `least(taken by this write, max(0, −own count after the sale rows))`.** A count that was already below zero before is not repaired by a later sale.
- **Nothing else changes**: prices, COGS (the altered filling's own cost), the recipe fingerprint, `toStockLines`, Neck supports (their chosen filling can be an altered one and then follows this rule), Variant `stock_quantity`.
- **The migration goes on live before the code is promoted.** With the code and without the migration, a sale would pass the new checks and still take only the altered count.

## Slices

| # | Slice | Blocked by | Type |
|---|---|---|---|
| 01 | The rule, its model check, ADR and glossary | — | AFK |
| 02 | An Order's sale makes the missing pouches from the base (SQL, money path) | 01 | AFK |
| 03 | Checks before a sale count the base | 01 | AFK |
| 04 | Inventory: Stock out, the row, low stock, Telegram | 01 | AFK |

## Out of scope

- Counting altered pouches made ahead of time differently (Stock in is unchanged).
- Giving 7D XL a base. The owner said it is not derived (2026-12-22).
- Undoing a conversion when an Order is cancelled before the pillow was built.

## As built, and what is left open

- **Fillings have no low-stock mark**, altered or plain: that mark is worked out from parts lists, and Configure strips fillings from them. Slice 04's criterion on it describes a case the app cannot save. If the owner wants a mark on a filling's row, that is new work.
- **Analytics**: the stock in and out totals net a conversion per group before counting it, so a pouch made when used reads 0 in and 1 out. Past periods change too, since Stock in conversions no longer count on both sides.
- **Stock out in Inventory takes no lock.** An Order and a Stock out reaching for the last ready-made pouch at the same moment leave the altered count at −1 and the base one too high. Order against Order is locked.
- **The lock key casts the Item id to integer.** An Item id above 2,147,483,647 would fail the sale; ids are near 113.
- **A failed stock read**: Save assignment now answers 500 and the shop check throws, where both used to read it as zero stock and refuse. `loadAssignedBuild` still loads, as before.
- **Not touched**: a Stock out typed in one drawer group and left there is still sent when another group is saved (older bug, found in review).
- **Release**: apply `20261223130000_altered_filling_made_when_used.sql` to live, then promote.
