# Slice 07: Costings shows the filling's cost

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 6
Owner review: **money**

## What to build

- `lib/costings/build-costs.ts`: a recipe line with `made_of_item_id` costs both Items. A missing cost on either marks the build uncosted and names which.
- `costings/builds/route.ts` passes the pair through `derivePackList`.
- A recipe with no choice shows "filling not chosen", using the usual filling's cost when one is set.
- The neck support's cost field is labelled "Cover and sewing" with one line of help. Its MSRP field is unchanged.
- "Inventory at cost" and the related totals leave neck supports out (`computeOnHandValueKpis` input).

## Acceptance criteria

- [ ] `buildCostOptions`: neck 4 + filling 1.60 gives 5.60; two recipes differing only in that filling differ by exactly the two fillings' costs (test).
- [ ] A basic pillow still leaves the neck support out, its filling's cost included (test).
- [ ] A null cost on the filling is reported against the filling (test).
- [ ] On-hand value excludes neck supports and still includes Ear Comfort Pads (test).
- [ ] Costings and the Order agree on COGS for one fixture build (test).
- [ ] Screenshot of the build cost table and the cost field. `reviewer` verdict recorded.

## Blocked by

- Slice 05. Decision 3.
