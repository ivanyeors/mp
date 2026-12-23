# PRD: A Cervical Neck Support is made of a filling the person chooses

Status: Decided. The owner answered all eight questions on 2026-12-22, and the ninth (the shop's "Build Your Pillow") the same day (see "Decisions" and "Open decisions"). Nothing is open.
Source: Owner, 2026-12-22: "each cervical neck support size have different variation of the [filling] depending on the customer's needs … this would not count as an inventory, but every time cervical neck support is selected inside the [filling] configuration template, we need to always ask for an option which [filling] is used. And this can come from any size (xs / s / m / l)." This replaces his message earlier the same day, that each size simply uses a different filling size.
ADR: `docs/adr/0075-neck-support-made-of-a-filling.md` (written by slice 01; take the next free number)
Builds on: ADR 0003, 0008, 0019, 0045, 0057; PRD `xray-pillow-ux`; alterations (`lib/inventory/alteration-stock.ts`)

## Problem Statement

A **Neck support** is recorded today as a finished good. Items 66 / 61 / 62 / 63 (XS / S / M / L) each have their own stock and their own cost. In reality it is a filling pouch inside a neck-support cover, and which filling goes in depends on the customer. So today:

- Nothing records which filling a customer's neck support was made of. The build team, a re-adjustment and a re-order cannot know.
- The filling used never leaves stock, and a count of "Cervical Neck Supports" leaves instead. Save assignment even refuses a pillow when that count runs out (`app/api/results/[id]/assign/route.ts`), whatever fillings are on the shelf.
- COGS charges a flat 3.00 or 10.00 whatever went in.

The brief **holds against the code**. A neck support could also be sold with nobody present to choose, in the shop and as a shopper's Add-on; the owner ended those sales (decision 5).

## Live data (read-only, 2026-12-22)

| What | Count |
|---|---|
| Filling Templates holding one | 39, all active, one piece each, always center / middle (XS 9, S 10, M 10, L 10; the XL templates use L). **44** once the five new `{size} - premium - default` recipes from the parallel work are applied |
| Product cards whose Default Filling Template holds one | 4: Premium M, L, XL and Basic M (being changed in separate work) |
| Results whose snapshot holds one | 28: 22 captured, 3 held, 2 expired, 1 cancelled. 3 of the 28 match no template |
| Held Results | 3: `21a0a49d`, `5dbc0cf6`, `79f88dcd`. All three are archived. No Result is `assigned` or `accepted`, and no draft holds one |
| Result Orders with one in `build_lines` | 25: 22 delivered, 3 cancelled |
| Orders with one in a cart or staff build snapshot | 5: 4 delivered, 1 cancelled |
| Orders buying one alone as a shop Variant | 3, all cancelled, the last on 2026-09-13. None pending |
| Orders with a neck support still waiting for stock to be taken | 0 |
| Results with one as an Add-on | 1, expired |
| Pillows on record (`customer_pillows.filling_placements`) holding one | 4 |
| Shop | 4 active Variants under one active product, `cervical-neck-support` (no reviews, no FAQ set, no campaign). `cart_items` holds none, but carts live in the browser. One blog post links to it: `what-is-tech-neck-and-how-can-a-pillow-help-fix-it-in-singapore` |
| Self-service pillow builds from the shop ("Build Your Pillow", `/mp-maker`) | 1 saved, in June; none became an Order |
| In-store Stock out from a recipe | none since July 2026 |
| On hand XS / S / M / L | 10 / 1 / 92 / 96. M and L each received 100 on 2026-12-20 |
| Stock value those counts carry at cost | $1,920 (30 + 10 + 920 + 960) |

Only 14 of the 28 Results use a neck support of the pillow's own size, so its size is a real choice and must not be derived from the pillow. No filling Item has size XS, so "xs / s / m / l" is read as the neck support's size. The filling list is not limited by size either, which satisfies the other reading.

## Decisions (owner, 2026-12-22)

Given through a choice dialog. The quoted text is the option he picked, or his own words.

| # | Question | Answer |
|---|---|---|
| 1 | Asked again for each customer when the recipe names a filling? | **B.** "Yes, every time. The recipe's filling is only a suggestion. Staff must pick the filling before they can save each customer's pillow." |
| 2 | Is a Type-8 with another filling in its neck support still a Type-8? | **A.** Still Type-8. The filling used is shown beside the neck support. |
| 3 | What does the neck support's own cost mean? | **A.** Cover and sewing only; the chosen filling's cost is added. **The four new numbers have not been given yet.** |
| 4 | Pouches per neck support | **A.** One, every size. |
| 5 | Sold by itself | **C.** "Stop selling it alone. A neck support only comes inside a premium pillow. It leaves the shop and the extras list." |
| 6 | Usual filling per size | Does not apply: "we are not selling it seperately anymore". There is no usual filling. |
| 7 | The 199 on hand | **A.** Not separate stock. All four counts go to zero, logged, and counting stops. |
| 8 | The recipes with no filling recorded | **B.** Left "not chosen". Staff pick the filling the next time each recipe is saved. |

## Solution

From Staff's side:

1. In any filling editor, picking Neck support and a size opens a second ring, **"Which filling is this one made of?"**, listing every active filling in every size. Nothing is placed until one is picked. Closing the ring places nothing.
2. The piece then reads "Neck M · 6D+ S" on the x-ray, the cut, the pack list and the insert order. Selecting it offers **Change filling**.
3. Loading a recipe into a **customer's** pillow leaves its neck support unanswered. The recipe's filling is offered as "Suggested by the recipe"; Staff press **Use 6D+ S** or **Choose another**, and cannot save until they have.
4. A neck support saved before this reads "Neck M · filling not chosen" in amber. It can be viewed anywhere, and must be answered before that recipe or pillow is saved again.
5. When it is sold, one pouch of the chosen filling leaves stock and the filling's cost counts.
6. Inventory lists the four sizes as "Made from fillings, not counted", with no number, Stock in or Stock out.
7. A neck support can no longer be bought on its own, by a shopper or through Staff.

From the developer's side: one nullable column says what a piece is made of. The neck support stays the **identity** of the piece (name, dimensions, drawing). One helper answers "which Item's stock does this take".

## User Stories

1. As Staff building a Filling Template, I am asked for the filling whenever I place a neck support of any size, so that the recipe can be made.
2. As Staff fitting a customer, I choose the filling in their neck support every time, with the recipe's own as a suggestion, without rebuilding the mix.
3. As the build team, I read which filling goes into each neck support on the pack list and the Order.
4. As inventory ops, I see the chosen filling go down when the pillow is sold, and no separate neck-support count.
5. As Staff, I am stopped with a clear message when a neck support has no filling chosen.
6. As the owner, I see the true cost of a build with a neck support in Costings and on the Order.
7. As the owner, I know nobody can buy a neck support on its own, and old links to it lead to Premium Mpillow.
8. As a customer, my pillow record shows what my neck support is made of.
9. As a developer, a check fails if a new reader or writer of Placements drops the choice.

## Implementation Decisions

### Data model

| Where | Change |
|---|---|
| `filling_template_placements` | `made_of_item_id bigint null references items(id)` |
| `result_filling_placements` | the same |
| `customer_pillows.filling_placements`, `order_items.customization_snapshot` (jsonb) | rows and lines may carry `made_of_item_id`; no migration |

- Null means "not chosen". There is no default, no "usual" filling and no separate flag. Slice 01's migration is the only schema change.
- Bolster tables are unchanged, since a neck support never goes in an Mbolster.
- TypeScript: `PillowPlacement.madeOfItemId?`, and `made_of_item_id?` on `PillowPlacementRow`, `PackLine`, `BuildLine` and `InventoryLine`.
- `item_id` keeps meaning "what the piece is". Swapping it for the filling's id would make Orders, charges and add-on labels call a neck support "6D+ S".
- **One helper**, `stockItemId(line) = line.made_of_item_id ?? line.item_id`, is the only place that rule is written.
- `suggestedMadeOfItemId?` on `PillowPlacement` is client-only (slice 04). `pillowPlacementsToRows` never writes it.

### Validation (`validatePillowPlacements`)

- `made_of_item_id` is allowed only on a neck support, and must be an Item of category `filling`. A retired filling already saved on a piece stays valid.
- A new option `requireNeckFilling` refuses a null with "Choose which filling the Cervical Neck Support is made of." Every save that sends pillow Placements passes it: template create/save, assist save-as-template, assign, filling-mix, reconfigure, Re-adjust, hold with a staff mix (staff-assisted Pay) and staff order builds.
- Fork and Promote do **not**: they copy existing rows, and the copy says "not chosen" until it is next edited.
- Loading, viewing and paying for a Result assigned earlier never fail on a null.

### Asking every time (decision 1)

- **Recipe into a customer's pillow.** One function, `asSuggestions(placements)`, moves each neck support's `madeOfItemId` to `suggestedMadeOfItemId` and leaves the choice null. It runs wherever recipe rows enter a customer's editor: `fetchPillowTemplate` in Staff assist (both the Template tool and a size or tier change), the landed template preview on Result detail, and the starting, chosen and reset recipe in Create order's build dialog.
- **Answering.** The piece shows "6D+ S suggested" with **Use 6D+ S** and **Choose another**. With no suggestion it shows only **Choose filling**. Two neck supports are two answers; there is no "use all".
- **Saving.** Save is refused while any neck support is unanswered, and says which. The server refuses a null as well, and **never fills it in from the recipe**. Save assignment has a path where the client sends no `placements` and the server uses the recipe's flat lines; that path must refuse when the recipe holds a neck support.
- **What the server cannot check.** An id copied from the recipe and one Staff confirmed look the same on the wire. The guarantee sits in `asSuggestions`, so each loading place has its own test.
- **A pillow's own saved answer is kept.** Re-opening the same customer's Result, or Re-adjusting their pillow, shows the answer Staff gave for that pillow. It came from Staff, not from a recipe, so it is not asked again. Loading a recipe over it asks again.
- **A choice survives** moving, copying and undo inside one pillow, a tier change that keeps the mix, and a kept draft (which stores the suggestion too).
- **Recipes in Configure** store their own choice. That is the suggestion.
- **Assigned before this ships.** Nothing is asked or blocked for the customer: they can finish and pay. While it is held or assigned with no Order, Staff see "filling not chosen" and answer it through Reconfigure. Live has none today; its 3 held Results are archived and are asked only if someone assigns them.

### Fingerprint, exact match and Promote

Decision 2: the filling inside a neck support is **not** part of the recipe's identity. `canonicalizePlacements` and `placementsExactMatch` stay as they are. A Type-8 whose neck support is filled differently for one customer is still Type-8: it keeps `filling_template_id`, its name on the customer's sheet, and its place in usage counts. The Result snapshot holds the real choice, and stock and COGS read the snapshot. No stored fingerprint changes.

Two consequences to build:
- "Unsaved changes" on Result detail uses `placementsExactMatch` (`mixDirty`), so changing only the filling would leave Save off. It needs a stricter comparison that includes `made_of_item_id`.
- No path may replace a Result's snapshot with the template's rows because the template "matches".

### Pack list

`flattenToPackList` / `derivePackList` tally by (`item_id`, `made_of_item_id`), so two M neck supports with different fillings are two lines. React keys and "remove all of this filling" use the pair. `placedChargeLines` is unaffected: only Ear Comfort Pads are charged.

### Stock and COGS

- **Stock.** Every place that turns lines into stock or shortages uses `stockItemId`: `resultSaleRows` and `buildSaleDeductionTransactions` (`lib/ecommerce/inventory-deduction.ts`), `findStockShortages`, `buildShortage` (`lib/staff-orders/builds.ts`), the restock of a Variant line, and `templateBuildSaleRows` (in-store Stock out). A shortage message names the filling.
- Loose pouches and a neck support made of the same filling are **added together** before the shortage check. In-store Stock out also sums before insert, because its unique index allows one row per sale line × Item.
- **Pouches per neck support:** one (decision 4), as one named constant.
- **COGS** = the filling's `cost_price` + the neck support's own `cost_price`, with the latter redefined as "cover and sewing, without the filling" (decision 3). Applies to `assembleBuild`, `buildLinesCost`, `componentsCostCents` and `resolveVariantCost`.
- **No price changes.** Placed in a premium pillow it is inside the pillow's MSRP, whichever filling is chosen.
- **A neck support's own Item never gets a stock row again**, apart from the write-off in slice 10. An unanswered one writes no row, is never short, and adds only its own cover-and-sewing cost.
- **The past stays.** Ledger rows, Order costs and snapshots are not rewritten.
- **Restock.** A Result restock reverses the rows its sale wrote. For an Order sold before this change that would put a piece back on the zeroed neck-support count, so restock skips neck-support Items. The filling inside was never recorded, so nothing goes back for it.

### When nobody has chosen

After slice 04 every pillow Staff save has an answer. These are the ways a sale can still meet an unanswered one:

| Path | Can it happen? | What it does |
|---|---|---|
| Result assigned before this shipped, then paid (`loadAssignedBuild` at Accept, Finish order, Pay, Mark paid) | Only if one is assigned before slice 04 is promoted. None today | Payment is never refused. No filling row, no filling cost. Staff can answer until it is paid |
| Order again on an expired or declined Result (`lib/results/reorder.ts`) | Yes: 2 on live. The customer does it alone and it goes straight to `assigned` | A recorded answer is copied, since it is the same person's pillow. A missing one stays missing: Staff see it and can answer until it is paid; otherwise as above |
| Self-service pillow in the shop cart ("Build Your Pillow" on `/shop/mpillow-premium`, and `/mp-maker`) | Yes. With no recipe picked it sends no fillings, so the sale adds the Default Filling Template (`pillowDefaults`). Picking a recipe that holds one is already refused ("only fillings allowed") | As the first row (owner, 2026-12-22: "nothing should change here"); a recipe's own choice is not used: it is only a suggestion |
| In-store Stock out from a recipe (`templateBuildSaleRows`) | Yes, Staff are present | **Asks**, with the recipe's as the suggestion, and refuses without an answer (slice 05) |
| Stock out of loose parts (`sellPart`, `sellCart` parts, Custom pillow drawer) | A neck support is refused | Refused (slice 08) |
| Staff order build, draft Result, Save assignment, Reconfigure | No | Refused at save |
| Staff order whose pay link was made before slice 04, paid later | Yes, for a few days around the release | As the first row. Staff can cancel and remake it to record an answer |
| Order paid before this but not yet deducted | None on live | As the first row |

When a sale does take nothing for one, the Order's timeline says so: "Neck support M: filling not chosen. No filling was taken from stock." None of these paths loses filling stock at volume today. The only one that could grow is the self-service cart, which the owner left unchanged (see "Open decisions", answered). The larger risk is the release order: see below.

### No longer sold on its own (decision 5)

"Leaves the shop" is a rule in code, because a switch in Settings can be flipped back. One predicate, `soldOnItsOwn(item)`, is false for a neck support. It is checked by:

| Where | Today | Becomes |
|---|---|---|
| `app/api/shop/checkout/route.ts` | Checks only `variant.is_active`, **not the product's status**. A cart saved in a browser can still pay for a product taken out of the shop | Refuses a neck-support Variant: "The Cervical Neck Support is no longer sold on its own. Remove it to continue." |
| `setProductListed`, product and Variant `PATCH` | Listing switches every Variant back on | Refuses |
| `pushFamilyToProducts`, `publishAccessoryFamily`, `addSizesToProduct`, Products → Add from Inventory, Inventory's Push button | Would make a new product | Refuses, and does not offer it |
| `archiveUnsellableItemProducts` ("Sync from Inventory") | **Restores an archived product to draft** when its Item is active with an MSRP | Treats it as unsellable: archives it and keeps it archived |
| `adoptManualProducts` | Could link a hand-made product to the Item by name | Skips it |
| `lib/staff-orders/{options,quote}.ts` | Offers active Variants of any product that is not archived, drafts included | Not offered; refused on quote |
| `app/api/results/addons/route.ts`, `suggestAddons` | Offered to shoppers and Staff | Not offered |
| hold, finish and reconfigure (`addonLines`) | Accepted from any client | Refused |
| `lib/results/reorder.ts` | Copies `addon_lines` | Drops a neck support; the reorder already reports a changed price |

Pages. `/shop/cervical-neck-support` redirects permanently to `/mpillow-premium` in both languages, and the three old Shopify addresses in `lib/shopify-redirects.ts` go straight there. The listing, sitemap, merchant feed, `llms.txt` product list, related products and campaign product picker all read active products, so they drop it once it is archived. The **Learn more** sheet stays, because it explains a part of Premium; its Shop button becomes "See Premium Mpillow". Text calling it an accessory you can buy is corrected (`llms-index.ts`, `guides-content.ts`, `page-faq/defaults.ts`). `slideInPageForProduct`, `scripts/seo/verify.mjs` and the slide-in page's `path` stop pointing at the product.

Live steps, all in slice 10: archive the product, switch off its 4 Variants, change the link in one blog post, and archive the product in Stripe. The Stripe step is tidying: its prices can only be charged through our checkout, which refuses.

**What stays.** The four Items, because recipes, Results and Orders point at them. The 3 cancelled Orders and the expired Add-on, as history. `item_prices.msrp` stays stored: nothing sells at it any more, but `addonDisplayRows` prices a past Result's add-on from it. Costings stops showing the field, and `costingGaps` stops asking for it.

### Behaviour on each surface

| Surface | Files | Behaviour |
|---|---|---|
| X-ray and Cross-section picker | `components/spatial/xray-pillow.tsx`, `xray-cross-section.tsx`, `lib/spatial-fillings/filling-groups.ts` | Second ring after the size, one shared implementation. Works at phone size and by keyboard; Escape goes back a ring |
| Piece chips, pack list, insert order | `components/spatial/xray-section-dock.tsx`, `xray-pack-list.tsx`, `insert-order-list.tsx` | "Neck M · 6D+ S", "filling not chosen", Change filling |
| Configure → Filling Template | `app/[lang]/settings/inventory/configure/[card]/page.tsx`, `configure/templates/**` | Choice required to save. The template list marks recipes with one not chosen |
| Staff assist mode | `components/configurator/staff-assist-panel.tsx`, `mp-config-client.tsx`, `lib/configurator/staff-assist*.ts` | Asks every time; the recipe's filling is a suggestion. The kept draft stores the answer and the suggestion |
| Result detail | `app/[lang]/settings/results/[id]/result-detail-client.tsx`, `lib/results/admin/**` | The same; Save assignment refuses "not chosen". A saved mix keeps its own answer |
| Customer page Re-adjust | `customer-pillow-readjust.tsx`, `app/api/shop/customers/[id]/pillow/readjust/route.ts` | Shows this pillow's own answer; asks when it has none. The change summary says "Neck M: 6D S → 6D+ S" |
| Staff Create order | `order-build-dialog.tsx`, `lib/staff-orders/builds.ts` | Asks every time, as Staff assist. A neck support on its own is not offered |
| Costings | `app/[lang]/settings/costings/page.tsx`, `lib/costings/**` | Build cost adds the filling; the neck support's cost field reads "Cover and sewing" and it has no MSRP field |
| Inventory | `app/[lang]/settings/inventory/page.tsx`, `actions.ts` | No count, Stock in, loose Stock out or Push. Stock out from a recipe asks for the filling. No low-stock view exists today, and `setThreshold` has no screen |
| Order detail | `order-detail-client.tsx` | Build lines read "Cervical Neck Support M, made of 6D+ S" |
| Profile, pillow sheet PDF | `lib/customer-pillow/**`, `components/customer-pillow/**` | Names the filling when known. When not known, just "Neck M": customers never see "not chosen" |
| Telegram stock lookup | `app/api/telegram/webhook/route.ts` | "Made from fillings, not counted" |
| Analytics | `app/[lang]/settings/analytics/actions.ts` | No code change. Movements appear under fillings from the switch on; earlier months keep the old rows |
| Rules Engine | `lib/rules-engine/**` | No change. It outputs templates, whose choice is a suggestion |
| Dimensions, drawing, firmness | `lib/spatial-fillings/dimensions.ts` | No change. The key stays `neck/<size>` |

Deleting a filling Item (`lib/inventory/item-uses.ts`) must also list recipes that use it inside a neck support. "Remove from" clears the choice and keeps the piece.

### Existing rows

- **39 templates, 44 with the new defaults:** left "not chosen" (decision 8). No backfill. The template list marks them, and saving one asks. Until a recipe is saved it gives no suggestion, so Staff choose from the full ring.
- **Results, Orders and Pillows on record:** never backfilled, because nobody recorded what went in. They read "not chosen" to Staff.
- **On-hand counts:** one logged `adjustment` row per size to zero, then no count is shown (decision 7). At cost that takes $1,920 off stock value. Filling counts do not change.

### Glossary (`CONTEXT.md`, slice 01)

**Neck support**, sentences that change:

| Today | Becomes |
|---|---|
| "An **Accessories** **Item** that **Staff** may also place inside a **premium** pillow on the **X-ray editor**, drawn as a pill." | adds: "It is made of a filling: whoever places one chooses which filling **Item**, of any size, it is **made of** (owner, 22-12-2026)." |
| "Its cost still counts in the build's COGS, and each piece comes out of its own stock." | "It is not counted in Inventory: each piece takes one pouch of the filling it is made of, and that filling's cost plus its own cover-and-sewing cost count in COGS." |
| "Bought on its own, as an **Add-on** beside the pillow, it is charged at its MSRP like any other." | "It is not sold on its own, in the shop, as an **Add-on** or by **Staff** (owner, 22-12-2026)." (slice 06) |

The premium-only sentence and the one saying a placed piece is inside the pillow's MSRP stay (owner, 4-11-2026), and so does "_Avoid_: re-categorising it as a filling". Add to _Avoid_: "a stock count of neck supports; an alteration (that is stocked in ready-made)".

New term: **Made of** (the filling a placed Neck support is filled with; null = not chosen; a recipe's is only a suggestion for a customer's pillow). Also amended: **Placement** (gains "and, for a Neck support, what it is made of"), **cell** ("flatten by summing identical `item_id`s" becomes "…identical Item and Made of"), **Ear Comfort Pad** (its "as a Neck support may" stays; its own stock is unchanged), and **Filling configuration** (Made of is not part of the fingerprint, per decision 2).

### ADRs and data-flow pages

- New ADR 0075: the decision and the alternatives below.
- Amend ADR 0008 (the pack list counts Item + Made of), ADR 0045 (a neck support is never pushed or listed; slice 06) and ADR 0057 (what a placed neck support costs and takes from stock).
- Slice 01 leaves out decision-dependent text. The slice that builds each behaviour adds its lines to ADR 0075, the amended ADR and `CONTEXT.md`.
- Update `docs/data-flows/inventory.md`, `purchases-to-inventory.md` and `settings.md` in the slice that changes each behaviour.

### Release order

Merging does not apply migrations to live; they are applied by hand on the owner's word. Staged builds read the live database (`CLAUDE.md`, "Merging to main does not go live"), so **slice 01's migration must be on live before any build that contains slice 01 is merged to `main`**, not merely before one is promoted. Since slice 01, `pillowPlacementsToRows` writes `made_of_item_id` on every row: without the column the hold and the Result filling-mix insert fail after the old rows were deleted, and that pillow loses its saved mix (found while building slice 01, 2026-12-22). From slice 02 every read names the column too. It only adds, so applying early is safe. There is no other schema migration.

**Decision 3's four cover-and-sewing costs must be entered when slice 05 is promoted.** Until then the $3 and $10 still include a filling, and COGS counts it twice.

**Slice 05 must not be promoted before slice 04.** Between them Staff could still save pillows with no answer, and 05 takes no stock for those, so every premium pillow sold would lose a pouch unrecorded. 04 first, or both in one promotion. **03 must not be promoted before 04** either: 03 lets recipes store a filling, and without 04 it would be copied into customers' pillows without asking.

Slice 06 needs nothing else and can be promoted on its own. Its live steps (slice 10, part A) follow the same day: between the two, the shop list still shows a card that leads to Premium Mpillow, and nothing can be bought.

## Considered alternatives

| Alternative | Why not |
|---|---|
| A "usual filling" per size for sales with nobody to choose | Planned first, dropped: the owner stopped those sales |
| Treat the recipe's filling as the answer | The owner wants it asked for every customer's pillow |
| Take the product out of the shop with the Listed switch alone | A saved cart can still pay, Staff can still sell a draft, and a sync or a switch brings it back |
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
- Checkout ignoring a product's status for **other** products taken out of the shop. Found while planning; worth its own issue.
- Answering a neck support after its Order is paid.
- Neck supports in basic pillows or an Mbolster.
- Ear Comfort Pad stock, and other accessories.
- Rewriting past Orders, costs or ledger rows.
- Reserving stock at hold.
- The new default recipes and new filling Items (separate work, same day). They only need to choose a filling for their neck support once slice 03 is in.

## Open decisions (owner)

None.

### Answered: the shop's "Build Your Pillow" (owner, 2026-12-22)

Asked: on the Premium page, "Build Your Pillow" lets a customer pay straight from the shop with no Staff involved, and every Premium default now holds a neck support; who picks its filling there? Offered: A send them to the customisation page, B use the recipe's filling, C Staff pick on the Order afterwards.

The owner chose none of the three. His words: "nothing should change here as we have alr allowed staff to view the recommendations and they can adjust/the filling of the cervical neck support before saving assignemnt."

So the shop flow is not changed by this PRD, and no slice adds a refusal, a recipe fallback or an Order-page step for it. The filling is chosen where Staff already review a pillow: before Save assignment (slice 04). A pillow that reaches an Order without passing an assignment keeps the rule in "When nobody has chosen": it takes no filling from stock for the neck support and the Order's timeline says so. Nobody has bought a pillow that way so far; if that changes, raise it again.
