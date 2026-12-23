# An altered filling is made from its base when it is used

Status: Accepted, from the owner's brief of 2026-12-23. The six decisions below were worked out from
that brief and are listed for the owner to overrule. Builds on
[ADR 0075](0075-neck-support-made-of-a-filling.md) (`toStockLines`).
PRD: `.claude/PRD-altered-fillings-made-when-used/`.

## Context

An **Altered filling** (6D Fold, 6D Corner, 6D Home, 6D Chamfer) is a plain pouch that someone has
reshaped. `items.alteration_of_item_id` names the plain pouch, its **Base**. Until now only Stock in could
give one a count, by converting Base pouches ahead of time. A sale took the altered filling's own count
and nothing else.

So one nobody had stocked in read zero while hundreds of Base pouches were on the shelf. Save assignment,
the shop's pillow check and Staff order builds refused the pillow. Where a sale did go through, the altered
count went below zero and the Base stayed too high. In the workshop the pouch is reshaped when the
pillow is built, so nobody needs that count.

The owner, 2026-12-23: "for all alteration fillings. We do not necessarily need to add in any stock.
Although we can, we do not need to do so. And if there is any customisation purchase with alterations, it
will just 'count' the alteration filling and deduct it from the derive[d] fillings."

## Decision

1. **Its own count first, then the Base.** A use of `n` takes what the altered filling has on hand, and
   the rest is made from the Base at that moment. Stock in ahead of time stays possible and is never
   required.
2. **Every altered filling**, old and new: any filling Item with a Base. Nothing is switched on per Item.
3. **One Base pouch per altered piece** (`BASE_POUCHES_PER_PIECE`, owner, 2026-12-20).
4. **The altered filling is what is counted as sold.** The sale row stays on the altered Item, so its history
   shows every one used. The part made from the Base is a conversion written with it: `+k` altered,
   `−k` Base, reason `assemble`, `metadata.made_when_used`. On hand stays the plain sum of the ledger.
5. **A restock puts it back on the altered filling's own count.** It is already reshaped, and the next use
   takes it first. No conversion is undone.
6. **Short is short of the Base.** A check that refuses today still refuses, but only when the altered
   filling's own count plus what its Base can spare is not enough. The Base's own use and every altered
   filling made from it in the same build come out of one number. Stock may still go below zero where it
   can today.

## How the rule is held

- **One pure function owns it**, `drawOnBases` in `lib/inventory/alteration-stock.ts`. Its `onShelf` is
  what each counted Item must have on hand; comparing that with on hand is the whole shortage rule.
  `madeWhenUsedRows` writes the conversion and `loadAlterationBases` reads which Items have a Base.
- **A count already below zero reads as zero.** What is made is `least(taken by this write, max(0, −own
  count after the sale rows))`, so a later sale does not repair an old shortfall.
- **One step only.** A Base is never itself an altered filling. None is today.
- **Who may write a conversion is a list** in `lib/inventory/alteration-stock.check.ts`: Stock in, and the
  SQL function `deduct_order_stock`. A return never may.

Slice 01, which wrote this record, built those functions and nothing that calls them. Slice 02 applies the
rule to an Order's sale, slice 03 to the checks before a sale, and slice 04 to Inventory and Telegram.

## Considered options

- **Never count an altered filling at all**, as with a Neck support: rejected. 6D Fold S, 6D Corner S and
  7D L have ready-made pouches on the shelf, and the owner wants Stock in to stay possible.
- **Write the sale row on the Base, with `made_into_item_id`**, as a Neck support does: rejected. The
  altered filling's history would no longer show what was sold, and the owner asked for it to be counted.
- **Give `inventory_balances.on_hand` a wider meaning**, own count plus the Base's: rejected. The Base's
  pouches would be counted once for itself and again for every filling made from it, and on hand would
  stop being the sum of the ledger.

## Consequences

- **The migration goes on live first**, before the code that relies on it is promoted. With the code and
  without the migration, a sale would pass the new checks and still take only the altered count.
- The rule is written twice, in TypeScript and in `deduct_order_stock`. Slice 02 adds a check that both
  give the same answer.
- An altered filling at zero is no longer out of stock while its Base has pouches. Any screen that
  reads its own count alone is wrong until it uses `drawOnBases`.
- An Order cancelled before the pillow was built does not undo the conversion.
