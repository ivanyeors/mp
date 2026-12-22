# A Neck support is made of a filling, chosen by whoever places it

Status: Accepted (owner, 2026-12-22). Amends [ADR 0008](0008-spatial-filling-placements.md) (what the
pack list counts by) and [ADR 0057](0057-a-staff-order-can-carry-a-pillow-or-bolster-build.md) (what a
Placement may carry). PRD: `.claude/PRD-neck-support-filling-choice/`.

## Context

A **Neck support** was recorded only as a finished good: four Items (XS, S, M, L), each with its own
stock and cost. In reality it is a filling inside a neck-support cover, and which filling goes in
depends on the customer. Nothing recorded that, so the build team, a re-adjustment and a re-order
could not know it, and the filling used never left stock.

The owner, 2026-12-22: "every time cervical neck support is selected inside the [filling]
configuration template, we need to always ask for an option which [filling] is used. And this can come
from any size (xs / s / m / l)", and it "would not count as an inventory".

## Decision

- **One nullable column says what a piece is made of.** `made_of_item_id` on
  `filling_template_placements` and `result_filling_placements` names a filling **Item**. Null means
  *not chosen*. There is no default, no separate flag and no backfill in the migration.
- **`item_id` keeps meaning what the piece is.** The Neck support stays the identity of the piece: its
  name, MSRP, dimensions and drawing. `made_of_item_id` is only what it is filled with.
- **Only a Neck support has one, and it must be a filling**, of any size and any family. The size of the
  filling is not tied to the size of the Neck support, nor either to the pillow. The rule needs both
  Items' categories, so it lives in `validatePillowPlacements`, not in the database.
- **Not chosen is refused only where a caller asks** (`requireNeckFilling`). Recipes and Results from
  before this read *not chosen* and must still open.
- **The pack list counts by Item and Made of.** Two M neck supports made of different fillings are two
  lines; made of the same one, a single line of 2. A recipe with no choice gives the list it always did.
- **One helper turns a line into the Item whose stock it takes**, `stockItemId`
  (`made_of_item_id ?? item_id`). That rule is written nowhere else.
- **Mbolster is unchanged.** A Neck support never goes in one, so its tables have no such column.

## Decisions still open

The PRD puts these to the owner. This record decides none of them; the slice that builds each one amends
it.

- Whether Staff are asked again on each customer's pillow when the recipe already says (1).
- Whether the filling inside a Neck support is part of a recipe's identity: its fingerprint, and whether
  a pillow still counts as that Filling Template (2). Until then the fingerprint does not see it.
- What a Neck support costs once its filling is known (3), and how many pouches go into one (4).
- What one sold on its own is made of, and so what it takes from stock and when the shop has it (5, 6).
- What the neck supports counted in Inventory today are, and when that count goes (7).
- How the recipes saved before this are filled in (8).

Until those slices are built, stock and COGS use the Neck support's own Item, as before.

## Considered options

- **Make each Neck support an alteration of one filling**: rejected. It fixes one filling per size and
  still keeps a count; the filling varies per customer.
- **One Item per neck size and filling**: rejected. About 64 Items to price, list and keep.
- **Store the filling as the piece's `item_id`, with an "is a neck support" flag**: rejected. The piece
  loses its size, dimensions and MSRP, and every Order line calls it by the filling's name.
- **Re-categorise it as a filling**: rejected. It would be charged, offered and listed as one.
- **Write the choice in the template's notes**: rejected. Stock and COGS cannot read it.
- **A general "made of" for every Item**: rejected. Nothing else needs it.

## Consequences

- **The migration goes on live first**, before any build that contains it serves anyone, a staged one
  included. `pillowPlacementsToRows` writes the column, and the hold and a Result's filling mix insert
  those rows as they are, so without the column those saves fail.
- Every reader and writer of pillow Placements has to carry the column, or the choice is dropped
  silently. `lib/spatial-fillings/api-contract.check.ts` is where that is enforced (slice 02).
- `filling_template_placements` and `result_filling_placements` now have two foreign keys to `items`, so
  a PostgREST embed of `items` from either must name its column. None exists today.
- A filling Item used only inside a Neck support cannot be deleted while a Placement names it.
