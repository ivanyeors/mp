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

## What the owner decided next, and which slice builds it

The PRD put eight questions to the owner, and a ninth came up while planning. The owner answered them all on
2026-12-22. Slice 01, which wrote this record, built only the column and the rules above. Each slice
below amends this record when it is built.

- **Staff are asked on every customer's pillow** (1): "Yes, every time. The recipe's filling is only a
  suggestion." Slice 03 asks in the filling picker and makes a recipe's own choice required to save
  it (see "Asking, as built"). Slice 04 asks again on each customer's pillow, offers the recipe's filling as the suggestion,
  and refuses to save until Staff have picked (see "Asking on a customer's pillow, as built").
- **The filling inside a Neck support is never part of a recipe's fingerprint** (2). A Type-8 with
  another filling in its Neck support is still Type-8. This holds already: `canonicalizePlacements` and
  `placementsExactMatch` do not read `made_of_item_id`. The filling used is shown beside the
  Neck support.
- **A Neck support's own cost means cover and sewing only** (3), and the chosen filling's cost is added
  to it. Slice 05 counts both in COGS and slice 07 will show both in Costings. The owner still has
  to give the four new costs; they are entered when slice 05 is promoted.
- **One pouch goes into one Neck support, at every size** (4), `POUCHES_PER_NECK_SUPPORT`. It leaves the
  chosen filling's stock. A Neck support with none chosen takes nothing and does not block a payment.
- **It is no longer sold on its own** (5): "Stop selling it alone. A neck support only comes inside a
  premium pillow." So there is **no usual filling** per size (6). Slice 06 will take it out of the shop,
  the Add-ons and Staff orders.
- **It is not separate stock** (7). Inventory shows no count for one (slice 08, below), and slice 10
  writes the on-hand counts off to zero in the ledger (below).
- **Recipes saved before this stay *not chosen*** until each is next saved (8). Nothing is backfilled.
- **The shop's *Build Your Pillow* is unchanged**: "nothing should change here". Staff choose the filling
  where they already review a pillow, before Save assignment. No slice adds a step or a refusal there.

## Stock and COGS (slice 05)

- **`toStockLines` turns build lines into stock lines**, and every sale, shortage check and Variant-line
  restock goes through it: the chosen filling's Item in place of the Neck support's, and a Neck support
  with none chosen left out. The Neck support's own Item never gets a stock row. The functions that take
  stock lines do not accept a line that still carries `made_of_item_id`, so a caller cannot skip it.
- **Shortages add the pouch to the loose ones** of the same filling, and name the filling.
- **COGS** is `pieceCost`: the Neck support's own cost plus the filling's; its own only when none is chosen.
- **A sale that leaves one out says so** on the Order's timeline (`filling_not_chosen`).
- **A Default Filling Template's choice is dropped** when a sale falls back on that template: nobody
  answered for that customer. **Stock out from a recipe asks**, because Staff are there, and the server
  refuses it without an answer for each Neck support.
- **Restock puts back what the sale took, except a Neck support.** An Order sold before this took one from
  the Neck support's own count, which is being written off, so nothing goes back for it, on either Item.

## Inventory (slice 08)

- **The four sizes stay on the Inventory page** for their name, image and cost, and read "Made from
  fillings, not counted" where a number was. Telegram answers in the same words.
- **The server refuses** Stock in, opening stock, a threshold and a loose Stock out of one, and refuses the
  whole save when one line of several is a Neck support. Stock out from a recipe is unaffected.

## Writing off the counts (slice 10)

- **One `adjustment` row per Neck support that is not at zero**, for the opposite of its on hand when it
  runs, with `metadata.reason = 'neck_supports_not_counted'`
  (`20261222130000_neck_support_counts_written_off.sql`). On hand is only ever the sum of the ledger, so
  nothing else is written and the history stays. Retired Neck supports are included. A second run adds nothing.
- **Applied by hand**, after slices 05 and 08 are promoted and the owner has seen the list in its header.

## Costings (slice 07)

- **Build cost uses `pieceCost`**, so Costings and an Order's COGS agree. A missing cost on the Neck support
  or on its filling marks the build uncosted and names the one that is missing.
- **None chosen is a note, not a gap**: the recipe costs the Neck support's own cost and says so.
- **A Neck support has one price field, Cover and sewing.** `costingGaps` never asks it for an MSRP. The stored
  MSRP is kept, because a past Result's add-on is priced from it.
- **On-hand value leaves Neck supports out.** What fills them is counted as filling stock.
- **`resolveVariantCost` accepts a line's choice, but no caller has one.** A Variant's `cost_price` is its
  product's own parts, `bom_lines`, which hold no fillings and have no `made_of_item_id`.

## Where a finished pillow is read back (slice 09)

- **A sale keeps the filling's name.** An Order's build lines and a **Staff** order's filling lines store
  `made_of_name` beside `made_of_item_id`, so renaming the Item later does not change an old Order.
- **Staff read** "Cervical Neck Support (M), made of 6D+ S", or "…, filling not chosen" for one inside a
  pillow with no answer. One bought on its own, on a past Order or Result, is only named.
- **A customer reads** "Neck M · 6D+ S" on their Profile and pillow sheet, and "Neck M" when nobody
  chose one for them. The Result emails and status page add "made of 6D+ S" when known and are otherwise unchanged.
  A customer never sees "not chosen".

## Asking, as built (slice 03)

- **One picker asks, wherever a piece is placed.** `FillingPicker`
  (`components/spatial/filling-picker.tsx`) is the bloom of both the x-ray and the Cross-section. A Neck
  support takes two picks, its size and then its filling, and nothing is placed before the second. It
  offers every filling it was given and pre-selects none. **Change filling** on a selected one opens the
  second ring alone.
- **Refused on save** in Configure (`PUT …/templates/[templateId]`) and in Staff assist's
  save-as-template (`POST /api/mp-config/assist`). Both check before they write, so a refused save leaves
  the name, sizes and pieces as they were. A save that sends no Placements (rename, sizes, active) does
  not ask. Fork and Promote do not ask either: they copy a recipe as it is.
- **"Filling not chosen" is for Staff.** The pickers' own surfaces and every **Staff** pack list and insert
  order say it, in amber with an icon. A read-only x-ray, and any list a customer reads, says plain
  "Neck M".
- **Retiring a filling clears the choice, never the piece.** `item-uses.ts` lists a recipe that uses the
  Item inside a Neck support; confirming sets `made_of_item_id` to null, so the recipe reads *not chosen*
  and has to be answered at its next save. Results keep theirs: they are records.

## Asking on a customer's pillow, as built (slice 04)

- **A recipe's filling arrives as a suggestion.** `asSuggestions` moves each `madeOfItemId` to
  `suggestedMadeOfItemId` wherever recipe rows enter a customer's editor: Staff assist, Result detail,
  Create order, and Re-adjust on a pillow still drawn from its recipe. The suggestion lives on the screen
  and in kept drafts; `pillowPlacementsToRows` never writes it.
- **`NeckFillingAnswers` asks for each piece on its own**: "Use 6D+ S" and "Choose another", or only
  "Choose filling" when the recipe has none. Save is off and names the pieces still to answer.
- **The server refuses whatever the screen did** (`requireNeckFilling`): assign, filling mix, Reconfigure,
  Re-adjust, a hold that carries a Staff mix, and Staff order builds. Assign and Reconfigure sent with no
  layout keep the stored one, so they check that too (`keptNeckFillingError`), and an assign that would fall
  back to a recipe's lines is refused when they hold a Neck support.
- **Customers are asked and refused nothing.** A shopper's hold carries no mix, and finish, accept and
  payment of a Result assigned with none chosen do not check. Staff answer the next time they save its mix.
- **A pillow on record that is still its recipe carries only the suggestion.** `pillowOnRecord` moves the
  recipe's filling to `suggested_made_of_item_id` for a linked recipe or a fitting's match. Staff read
  "filling not chosen", Re-adjust offers it, and the customer's Profile and pillow sheet name the Neck
  support alone. A re-adjusted or ordered pillow keeps its answer.
- **On a Basic pillow Result detail says a Neck support is for premium pillows only**, and asks nothing.
- **A saved answer is kept.** A saved mix, a re-adjusted or ordered pillow, or a build opened again shows its
  answer; loading a recipe over it asks.
- **`sameMix` decides whether there is anything to save** on Result detail, so a change of filling alone
  counts. `placementsExactMatch` still decides whether it is the recipe, and still ignores the filling.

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

- **The migration goes on live first**, before any build that contains it is merged to `main`:
  staged builds read the live database. `pillowPlacementsToRows` writes the column, and the hold and a Result's filling mix insert
  those rows as they are, so without the column those saves fail.
- Every reader and writer of pillow Placements has to carry the column, or the choice is dropped
  silently. `lib/spatial-fillings/api-contract.check.ts` is where that is enforced (slice 02).
- `filling_template_placements` and `result_filling_placements` now have two foreign keys to `items`, so
  a PostgREST embed of `items` from either must name its column. None exists today.
- The foreign key refuses only a real SQL delete of a filling Item. Deleting one in Inventory retires it
  (`deleteInventoryItem` sets `is_active = false`), so the key never fires, and
  `lib/inventory/item-uses.ts` looked only at `item_id`: a filling used only inside a Neck support
  was retired with no warning. Since slice 03 those recipes are listed first and their choice is cleared.
