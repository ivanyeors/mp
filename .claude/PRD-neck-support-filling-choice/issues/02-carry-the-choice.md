# Slice 02: Carry the choice through every read and write

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 9
Owner review: **money** (hold, staff orders)

## What to build

Every path that reads, validates, copies or saves pillow Placements keeps `made_of_item_id`. Nothing asks for it yet and stock does not use it yet.

- **Templates:** `configure/templates/route.ts`, `[templateId]/route.ts`, `[templateId]/fork/route.ts`, `configure/unpromoted/route.ts` (Promote copies the representative's choice), `configure/calibration/page.tsx`, `app/api/mp-config/assist/route.ts` and `assist/context/route.ts`, `app/api/mp-basic/recommend/route.ts`, `app/api/shop/customize/route.ts`, `lib/filling-templates/pack.ts`.
- **Results:** `app/api/results/hold/submit.ts`, `[id]/route.ts`, `[id]/assign`, `[id]/filling-mix`, `[id]/reconfigure`; `lib/results/{assigned-build,assign-prep,staff-edit,resume-finish,reorder,filling-snapshot,order-build-snapshot}.ts`, `lib/results/admin/filling-mix.ts`.
- **Staff orders:** `lib/staff-orders/{shared,builds,build-snapshot}.ts`.
- **Pillow on record:** `app/api/shop/customers/[id]/pillow/readjust/route.ts`, `lib/customer-pillow/{bought,view,load}.ts`.
- **A recipe's choice is only a suggestion for a customer's pillow** (decision 1). This slice carries it through the reads; slice 04 stops it becoming the answer. No recipe has a choice until slice 03, so nothing is inherited from this slice alone.
- **Order again** (`lib/results/reorder.ts`) copies a recorded answer. A missing one stays missing.
- **Kept draft:** `lib/configurator/staff-assist-draft.ts` accepts and restores it. A draft saved before this still loads.
- **Lines:** `BuildLine` and `InventoryLine` gain `made_of_item_id`; `assembleBuild`, `buildResultOrderSnapshot`, `chosenLines` and `mergeBuildLines` pass it on.
- **Item reads:** loaders that fetch Items by the pack's `item_id` also fetch the made-of Items, so names and costs are there for later slices.

## Acceptance criteria

- [ ] `api-contract.check.ts` requires `made_of_item_id` in every pillow Placement column list. Readers on its exemption list are re-justified: `assign-prep.ts`, `results/[id]/route.ts` and `pack.ts` select `item_id` alone today and must now select both. Shown failing first.
- [ ] The same check requires each write route's zod schema to accept `made_of_item_id`. zod drops unknown keys silently, which is the likely bug.
- [ ] Route tests: save → read back keeps the choice for template PUT, fork, Promote, assign, filling-mix, reconfigure, hold with a staff mix, Re-adjust and staff order create.
- [ ] A Result Order's `build_lines` and `filling_placements` carry it (test).
- [ ] Payloads without the field behave as before: no existing test changes its expected values.
- [ ] Prices, totals and stock rows are unchanged (existing tests).
- [ ] `reviewer` verdict recorded.

## Blocked by

- Slice 01. Its migration must be on live before a build with slice 01 or this one is merged to `main` (PRD, "Release order").
