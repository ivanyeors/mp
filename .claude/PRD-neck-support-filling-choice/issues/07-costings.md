# Slice 07: Costings shows the filling's cost

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 6
Owner review: **money**

## What to build

- `lib/costings/build-costs.ts`: a recipe line with `made_of_item_id` costs both Items. A missing cost on either marks the build uncosted and names which.
- `costings/builds/route.ts` passes the pair through `derivePackList`.
- A recipe with no choice counts only the cover-and-sewing cost and says "neck support filling not chosen". It is not marked uncosted: up to 44 recipes start this way.
- A recipe's own choice is used for its cost here and in `resolveVariantCost`. That is an estimate of the recipe; the Order uses the filling Staff picked.
- The neck support's cost field is labelled "Cover and sewing" with one line of help: "Without the filling. The filling's cost is added." It has no MSRP field, and `costingGaps` does not ask for one, since it is not sold on its own. The stored MSRP is kept: `addonDisplayRows` prices a past Result's add-on from it.
- "Inventory at cost" and the related totals leave neck supports out (`computeOnHandValueKpis` input).

## Acceptance criteria

- [ ] `buildCostOptions`: neck 4 + filling 1.60 gives 5.60; two recipes differing only in that filling differ by exactly the two fillings' costs (test).
- [ ] A basic pillow still leaves the neck support out, its filling's cost included (test).
- [ ] A recipe with no choice costs 4 and carries the note (test).
- [ ] A neck support with a cost and no MSRP is not flagged "Add cost"; an Ear Comfort Pad without an MSRP still is (test).
- [ ] Saving Costings leaves the neck support's stored MSRP unchanged (test).
- [ ] A null cost on the filling is reported against the filling (test).
- [ ] On-hand value excludes neck supports and still includes Ear Comfort Pads (test).
- [ ] Costings and the Order agree on COGS for one fixture build (test).
- [ ] Screenshot of the build cost table and the cost field. `reviewer` verdict recorded.

## Blocked by

- Slice 05. The owner still has to give the four cover-and-sewing costs (decision 3). They are data, entered at release, and do not block building.
