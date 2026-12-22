# PRD: A Cervical Neck Support is made of a filling the person chooses

Status: Draft. Eight decisions are the owner's (see "Open decisions"); each slice names the ones that block it.
Source: Owner, 2026-12-22: "each cervical neck support size have different variation of the [filling] depending on the customer's needs … this would not count as an inventory, but every time cervical neck support is selected inside the [filling] configuration template, we need to always ask for an option which [filling] is used. And this can come from any size (xs / s / m / l)." This replaces his message earlier the same day, that each size simply uses a different filling size.
ADR: `docs/adr/0075-neck-support-made-of-a-filling.md` (written by slice 01; take the next free number)
Builds on: ADR 0003, 0008, 0019, 0045, 0057; PRD `xray-pillow-ux`; alterations (`lib/inventory/alteration-stock.ts`)

## Problem Statement

A **Neck support** is recorded today as a finished good. Items 66 / 61 / 62 / 63 (XS / S / M / L) each have their own stock and their own cost. In reality it is a filling pouch inside a neck-support cover, and which filling goes in depends on the customer. So today:

- Nothing records which filling a customer's neck support was made of. The build team, a re-adjustment and a re-order cannot know.
- The filling used never leaves stock, and a count of "Cervical Neck Supports" leaves instead. Save assignment even refuses a pillow when that count runs out (`app/api/results/[id]/assign/route.ts`), whatever fillings are on the shelf.
- COGS charges a flat 3.00 or 10.00 whatever went in.

The reading in the brief **holds against the code**, with one gap: a neck support is also sold with nobody present to choose, in the shop and as a shopper's Add-on. Those sales need a rule of their own (decision 5).

## Live data (read-only, 2026-12-22)

| What | Count |
|---|---|
| Filling Templates holding one | 39, all active, one piece each, always center / middle (XS 9, S 10, M 10, L 10; the XL templates use L) |
| Product cards whose Default Filling Template holds one | 4: Premium M, L, XL and Basic M (being changed in separate work) |
| Results whose snapshot holds one | 28: 22 captured, 3 held, 2 expired, 1 cancelled. 3 of the 28 match no template |
| Held Results (need a choice before Save assignment) | 3: `21a0a49d`, `5dbc0cf6`, `79f88dcd` |
| Result Orders with one in `build_lines` | 25: 22 delivered, 3 cancelled |
| Orders with one in a cart or staff build snapshot | 5: 4 delivered, 1 cancelled |
| Orders buying one alone as a shop Variant | 3, all cancelled |
| Orders with a neck support still waiting for stock to be taken | 0 |
| Results with one as an Add-on | 1, expired |
| Pillows on record (`customer_pillows.filling_placements`) holding one | 4 |
| Shop | 4 active Variants under one active product, `cervical-neck-support` |
| On hand XS / S / M / L | 10 / 1 / 92 / 96. M and L each received 100 on 2026-12-20 |
| Stock value those counts carry at cost | $1,920 (30 + 10 + 920 + 960) |

Only 14 of the 28 Results use a neck support of the pillow's own size, so its size is a real choice and must not be derived from the pillow. No filling Item has size XS, so "xs / s / m / l" is read as the neck support's size. The filling list is not limited by size either, which satisfies the other reading.

## Solution

From Staff's side:

1. In any filling editor, picking Neck support and a size opens a second ring, **"Which filling is this one made of?"**, listing every active filling in every size. Nothing is placed until one is picked. Closing the ring places nothing.
2. The piece then reads "Neck M · 6D+ S" on the x-ray, the cut, the pack list and the insert order. Selecting it offers **Change filling**.
3. A neck support saved before this reads "Neck M · filling not chosen" in amber. It can be opened and viewed anywhere, and must be answered before that recipe or pillow is saved again.
4. When it is sold, one pouch of the chosen filling leaves stock and the filling's cost counts.
5. Inventory lists the four sizes as "Made from fillings, not counted" and shows no number or Stock in for them. Their MSRP stays.

From the developer's side: one nullable column says what a piece is made of. The neck support stays the **identity** of the piece (name, MSRP, dimensions, drawing). One helper answers "which Item's stock does this take".

## User Stories

1. As Staff building a Filling Template, I am asked for the filling whenever I place a neck support of any size, so that the recipe can be made.
2. As Staff fitting a customer, I can change the filling in their neck support without rebuilding the mix.
3. As the build team, I read which filling goes into each neck support on the pack list and the Order.
4. As inventory ops, I see the chosen filling go down when the pillow is sold, and no separate neck-support count.
5. As Staff, I am stopped with a clear message when a neck support has no filling chosen.
6. As the owner, I see the true cost of a build with a neck support in Costings and on the Order.
7. As a shopper, I can still buy a neck support alone, and the shop shows it available while its usual filling is.
8. As a customer, my pillow record shows what my neck support is made of.
9. As a developer, a check fails if a new reader or writer of Placements drops the choice.

## Implementation Decisions

### Data model

| Where | Change |
|---|---|
| `filling_template_placements` | `made_of_item_id bigint null references items(id)` |
| `result_filling_placements` | the same |
| `items` | `usual_made_of_item_id bigint null references items(id)`, with a check that it is null unless `category = 'accessories'` (slice 06, decision 5) |
| `customer_pillows.filling_placements`, `order_items.customization_snapshot` (jsonb) | rows and lines may carry `made_of_item_id`; no migration |
| `variant_stock` (view) | for an Item with `usual_made_of_item_id`, on hand is that filling's (slice 06) |

- Null means "not chosen". There is no default and no separate flag.
- Bolster tables are unchanged, since a neck support never goes in an Mbolster.
- TypeScript: `PillowPlacement.madeOfItemId?`, and `made_of_item_id?` on `PillowPlacementRow`, `PackLine`, `BuildLine` and `InventoryLine`.
- `item_id` keeps meaning "what the piece is". Swapping it for the filling's id would make Orders, charges and add-on labels call a neck support "6D+ S".
- **One helper**, `stockItemId(line) = line.made_of_item_id ?? line.item_id`, is the only place that rule is written.

### Validation (`validatePillowPlacements`)

- `made_of_item_id` is allowed only on a neck support, and must be an Item of category `filling`. A retired filling already saved on a piece stays valid.
- A new option `requireNeckFilling` refuses a null with "Choose which filling the Cervical Neck Support is made of." Template create/save, assist save-as-template, assign, filling-mix, reconfigure, Re-adjust, staff-assisted Pay and staff order builds pass it.
- Fork and Promote do **not**: they copy existing rows, and the copy says "not chosen" until it is next edited.
- Loading, viewing and paying for a Result assigned earlier never fail on a null.

### Fingerprint, exact match and Promote

Recommended (decision 2): the filling inside a neck support is **not** part of the recipe's identity. `canonicalizePlacements` and `placementsExactMatch` stay as they are. A Type-8 whose neck support is filled differently for one customer is still Type-8: it keeps `filling_template_id`, its name on the customer's sheet, and its place in usage counts. The Result snapshot holds the real choice, and stock and COGS read the snapshot. No stored fingerprint changes.

Two consequences to build:
- "Unsaved changes" on Result detail uses `placementsExactMatch` (`mixDirty`), so changing only the filling would leave Save off. It needs a stricter comparison that includes `made_of_item_id`.
- No path may replace a Result's snapshot with the template's rows because the template "matches".

If the owner picks the other option, the canonical id becomes `itemId:madeOf` when chosen and stays the bare id when not. "Promoted" must then compare both forms, or the 25 past Results that match a template would all appear as Unpromoted configurations.

### Pack list

`flattenToPackList` / `derivePackList` tally by (`item_id`, `made_of_item_id`), so two M neck supports with different fillings are two lines. React keys and "remove all of this filling" use the pair. `placedChargeLines` is unaffected: only Ear Comfort Pads are charged.

### Stock and COGS

- **Stock.** Every place that turns lines into stock or shortages uses `stockItemId`: `resultSaleRows` and `buildSaleDeductionTransactions` (`lib/ecommerce/inventory-deduction.ts`), `findStockShortages`, `buildShortage` (`lib/staff-orders/builds.ts`), the restock of a Variant line, and `templateBuildSaleRows` (in-store Stock out). A shortage message names the filling.
- Loose pouches and a neck support made of the same filling are **added together** before the shortage check. In-store Stock out also sums before insert, because its unique index allows one row per sale line × Item.
- **Pouches per neck support:** one, the same as an alteration (decision 4). Any other number is one constant.
- **COGS** = the filling's `cost_price` + the neck support's own `cost_price`, with the latter redefined as "cover and sewing, without the filling" (decision 3). "Filling only" is the same code with 0 entered. Applies to `assembleBuild`, `buildLinesCost`, `componentsCostCents` and `resolveVariantCost`.
- **MSRP does not change anywhere.** Placed in a premium pillow it is inside the pillow's MSRP; bought alone it is charged at its own.
- **Not chosen:** stock and COGS fall back to the usual filling for that size. Until slice 06 sets one, they fall back to the neck support itself, exactly as today. No sale fails for want of a choice.
- **The past stays.** Ledger rows, Order costs and snapshots are not rewritten. A Result restock reverses the rows its sale wrote, so an old Order puts back what it took.

### Usual filling, and neck supports sold on their own (decisions 5 and 6)

The shop, a shopper's Add-on and in-store parts have no filling editor. Each of the four Items gets one **usual filling**, set on the Inventory page. It decides:
- what a shop Variant, an Add-on line (`addon_lines` stays `{ item_id, quantity }`), a staff order line and an in-store part take from stock;
- the shop's availability, through `variant_stock`, so the product page, cart, checkout, feed and JSON-LD follow with no change of their own;
- which filling the second ring marks "usual". It is a mark, never a pre-made choice.

`items.alteration_of_item_id` is not reused: the Add-ons route hides Items that have it, and Stock in converts pouches because of it.

### Behaviour on each surface

| Surface | Files | Behaviour |
|---|---|---|
| X-ray and Cross-section picker | `components/spatial/xray-pillow.tsx`, `xray-cross-section.tsx`, `lib/spatial-fillings/filling-groups.ts` | Second ring after the size, one shared implementation. Works at phone size and by keyboard; Escape goes back a ring |
| Piece chips, pack list, insert order | `components/spatial/xray-section-dock.tsx`, `xray-pack-list.tsx`, `insert-order-list.tsx` | "Neck M · 6D+ S", "filling not chosen", Change filling |
| Configure → Filling Template | `app/[lang]/settings/inventory/configure/[card]/page.tsx`, `configure/templates/**` | Choice required to save. The template list marks recipes with one not chosen |
| Staff assist mode | `components/configurator/staff-assist-panel.tsx`, `mp-config-client.tsx`, `lib/configurator/staff-assist*.ts` | Arrives with the template's choice, can be changed. The kept draft stores it |
| Result detail | `app/[lang]/settings/results/[id]/result-detail-client.tsx`, `lib/results/admin/**` | The same; Save assignment refuses "not chosen" |
| Customer page Re-adjust | `customer-pillow-readjust.tsx`, `app/api/shop/customers/[id]/pillow/readjust/route.ts` | The same; the change summary says "Neck M: 6D S → 6D+ S" |
| Staff Create order | `order-build-dialog.tsx`, `lib/staff-orders/builds.ts` | The same |
| Costings | `app/[lang]/settings/costings/page.tsx`, `lib/costings/**` | Build cost adds the filling; the neck support's cost field reads "Cover and sewing" |
| Inventory | `app/[lang]/settings/inventory/page.tsx`, `actions.ts` | No count and no Stock in; Usual filling picker. No low-stock view exists today, and `setThreshold` has no screen |
| Order detail | `order-detail-client.tsx` | Build lines read "Cervical Neck Support M, made of 6D+ S" |
| Profile, pillow sheet PDF | `lib/customer-pillow/**`, `components/customer-pillow/**` | Names the filling when known. When not known, just "Neck M": customers never see "not chosen" |
| Telegram stock lookup | `app/api/telegram/webhook/route.ts` | "Made from fillings, not counted" |
| Analytics | `app/[lang]/settings/analytics/actions.ts` | No code change. Movements appear under fillings from the switch on; earlier months keep the old rows |
| Rules Engine | `lib/rules-engine/**` | No change. It outputs templates, which carry the choice |
| Dimensions, drawing, firmness | `lib/spatial-fillings/dimensions.ts` | No change. The key stays `neck/<size>` |

Deleting a filling Item (`lib/inventory/item-uses.ts`) must also list recipes that use it inside a neck support. "Remove from" clears the choice and keeps the piece.

### Existing rows

- **39 templates:** stamped with the usual filling for their neck support's size, then corrected by Staff where a recipe differs (decision 8). Selected by Item, not by template id, because the default recipes are being rewritten in parallel.
- **Results, Orders and Pillows on record:** never backfilled, because nobody recorded what went in. They read "not chosen" to Staff. The 3 held Results are answered at Save assignment.
- **On-hand counts:** decision 7.

### Glossary (`CONTEXT.md`, slice 01)

**Neck support**, sentences that change:

| Today | Becomes |
|---|---|
| "An **Accessories** **Item** that **Staff** may also place inside a **premium** pillow on the **X-ray editor**, drawn as a pill." | adds: "It is made of a filling: whoever places one chooses which filling **Item**, of any size, it is **made of** (owner, 22-12-2026)." |
| "Its cost still counts in the build's COGS, and each piece comes out of its own stock." | "It is not counted in Inventory: each piece takes one pouch of the filling it is made of, and that filling's cost plus its own cover-and-sewing cost count in COGS." |
| "Bought on its own, as an **Add-on** beside the pillow, it is charged at its MSRP like any other." | adds: "and is made of the **Usual filling** for its size." |

The premium-only and MSRP sentences stay (owner, 4-11-2026), and so does "_Avoid_: re-categorising it as a filling". Add to _Avoid_: "a stock count of neck supports; an alteration (that is stocked in ready-made)".

New terms: **Made of** (the filling a placed Neck support is filled with; null = not chosen) and **Usual filling**. Also amended: **Placement** (gains "and, for a Neck support, what it is made of"), **cell** ("flatten by summing identical `item_id`s" becomes "…identical Item and Made of"), **Ear Comfort Pad** (its "as a Neck support may" stays; its own stock is unchanged), and **Filling configuration** (Made of is not part of the fingerprint, per decision 2).

### ADRs and data-flow pages

- New ADR 0075: the decision and the alternatives below.
- Amend ADR 0008 (the pack list counts Item + Made of), ADR 0045 (a Variant's stock may be its usual filling's) and ADR 0057 (what a placed neck support costs and takes from stock).
- Update `docs/data-flows/inventory.md`, `purchases-to-inventory.md` and `settings.md` in the slice that changes each behaviour.

### Release order

Merging does not apply migrations to live; they are applied by hand on the owner's word. Every query that names the new column fails without it, so **slice 01's migration must be on live before a build containing slice 02 is promoted**, and slice 06's before slice 06. Both only add, so applying early is safe. Decision 3's cost numbers are entered at the same time as slice 05 is promoted, or COGS counts the filling twice.

## Considered alternatives

| Alternative | Why not |
|---|---|
| Make each neck support an alteration of one filling | Fixes one filling per size and still keeps a count; the owner said it varies per customer and is not counted |
| One Item per neck size × filling | 4 × about 16 Items to price, list and keep, each with a count nobody wants |
| Store the filling as the piece's `item_id` with an "is a neck support" flag | Loses the size, dimensions and MSRP, and mislabels every Order line |
| Re-categorise it as a filling | It would be charged, offered and listed as a filling; the glossary rules it out |
| Keep the choice in the template's notes | Stock and COGS cannot read it |
| A general "made of" for every Item | Nothing else needs it |

## Testing Decisions

- Pure rules (`core.ts`, `build-assembly`, `build-costs`, `inventory-deduction`) get `*.test.ts` cases using **different** ids, costs and stock for the neck support and the filling, so code that reads the wrong one fails.
- `lib/spatial-fillings/api-contract.check.ts` already forces every Placement reader to select `row_index` and the offsets. Extend it to `made_of_item_id`; it is the guard against a silently dropped choice.
- Screens: preview screenshots (`.claude/skills/preview`), desktop and phone.
- Fixtures gain one recipe with a choice and one without.

## Out of scope

- Changing any MSRP, or charging by filling.
- Different size, thickness or firmness on the x-ray per filling.
- Asking the shopper to choose a filling.
- Neck supports in basic pillows or an Mbolster.
- Ear Comfort Pad stock, and other accessories.
- Rewriting past Orders, costs or ledger rows.
- Reserving stock at hold.
- The new default recipes and new filling Items (separate work, same day). They only need to choose a filling for their neck support once slice 03 is in.

## Open decisions (owner)

Recommendation first in each.

### 1. When a recipe already says which filling the neck support uses, should Staff be asked again for each customer?
- **A. (Recommended) No: it arrives filled in from the recipe, and Staff can change it.** One tap when a customer needs something different, none when they don't.
- B. Yes, every time. The recipe's filling is only a suggestion, and Staff must pick before they can save each pillow.
- C. Recipes never name a filling; it is only chosen on each customer's pillow. Recipes then can't show their full cost.

Blocks: 03 (option C), 04.

### 2. If a customer's Type-8 pillow gets a different filling in its neck support, is it still a Type-8?
- **A. (Recommended) Yes.** It keeps the name Type-8, and the filling used is shown beside the neck support.
- B. No, it is a custom mix. It loses the Type-8 name on the customer's record and appears in the list of unnamed mixes to turn into recipes.

Blocks: 04.

### 3. Inventory says a neck support costs you $3 (XS) or $10 (S, M, L). What does that pay for?
- **A. (Recommended) From now on it means the cover and sewing only.** You give us four new numbers, and the system adds the filling's cost ($1.60 to $2.90 today).
- B. Ignore it. A neck support costs only what its filling costs.
- C. It is the whole finished cost. Keep $3 / $10 whichever filling is used.

Blocks: 05, 07.

### 4. How many filling pouches go into one neck support?
- **A. (Recommended) One, for every size.**
- B. It depends on the size. Tell us how many for XS, S, M and L.

Blocks: 05.

### 5. When someone buys a neck support by itself (shop, or as an extra beside the pillow), who decides the filling?
- **A. (Recommended) Each size has a "usual filling" you set once.** The sale takes one from that filling, and the shop shows "in stock" while that filling is. The buyer is not asked.
- B. The same, but Staff can also change the filling afterwards when it was added beside a customised pillow. This adds a step on the Result page.
- C. Stop selling it by itself; it only comes inside a premium pillow.

Blocks: 06.

### 6. Which filling is the usual one for each size?
- **A. (Recommended as a starting point) XS and S: 6D+ S. M and L: 6D+ L.** This is a guess from size and from what you hold most of (1,797 and 1,478 pouches). Please correct it.
- B. 6D+ S for every size.
- C. Your own list: XS = ?, S = ?, M = ?, L = ?

Blocks: 10, and entering the values in 06.

### 7. Inventory shows 199 neck supports on hand (XS 10, S 1, M 92, L 96). What are they?
- **A. (Recommended) Not separate stock: set all four to zero and stop counting.** The write-off is logged. Stock value at cost drops by $1,920; filling counts don't change.
- B. Real finished pieces on the shelf: sell these first, then start using fillings. Staff keep seeing a count until it reaches zero, and we can't say what is inside them.
- C. Pouches entered under the wrong name: move them into the count of a filling you name.

Blocks: 08, 10.

### 8. 39 saved recipes already have a neck support with no filling recorded. How should they be filled in?
- **A. (Recommended) Fill all of them with the usual filling for that size (question 6), and Staff correct the exceptions.**
- B. Leave them "not chosen". Staff pick the filling the next time each recipe or pillow is saved.
- C. You give us the filling for each recipe (we can send the list of 39).

Blocks: 10.
