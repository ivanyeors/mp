# Slice 04: Ask every time on a customer's pillow

Type: AFK
Parent: PRD `neck-support-filling-choice`, "Asking every time"
User stories covered: 2, 5
Owner review: **money** (hold, staff orders)

## What to build

Decisions 1 (ask every time) and 2 (still Type-8).

- `suggestedMadeOfItemId` on `PillowPlacement`, client-only, and `asSuggestions(placements)`: moves each neck support's choice to the suggestion and leaves the choice null. The row mapper never writes the suggestion.
- Call it wherever recipe rows enter a customer's editor:
  - Staff assist: `fetchPillowTemplate`, for the Template tool and for a size or tier change.
  - Result detail: the landed template preview.
  - Create order: the starting, chosen and reset recipe in `order-build-dialog.tsx`.
- An unanswered piece shows "6D+ S suggested" with **Use 6D+ S** and **Choose another**, or only **Choose filling** when the recipe has none. Each neck support is answered separately.
- A pillow's own saved answer is kept when it is opened again: a saved Result mix, Re-adjust, a build re-opened inside the order draft.
- An answer survives moving, copying, undo and a tier change that keeps the mix. Kept drafts store the answer and the suggestion.
- `requireNeckFilling` on assign, filling-mix, reconfigure, Re-adjust, hold with a staff mix, and staff order builds. The client names the piece before sending; the server refuses regardless and never fills it from the recipe.
- Save assignment sent **without** `placements` falls back to the recipe's flat lines today. It must refuse when that recipe holds a neck support.
- "Unsaved changes" on Result detail (`mixDirty`) sees a change of filling alone. Use a stricter comparison beside `placementsExactMatch`, not a change to it. Re-adjust compares whole rows already, so it only needs a test.
- A changed filling keeps `filling_template_id` and the recipe's name. No path swaps the snapshot for the recipe's rows.
- Re-adjust's change summary lists a changed neck-support filling.
- A Result assigned before this, or ordered again with none: the customer can still finish and pay. Staff see "filling not chosen" and can answer in Reconfigure until there is an Order.

## Files

`lib/spatial-fillings/core.ts`, `components/configurator/staff-assist-panel.tsx`, `lib/configurator/staff-assist*.ts`, `app/[lang]/mp-config/mp-config-client.tsx`, `app/[lang]/settings/results/[id]/result-detail-client.tsx`, `app/[lang]/settings/customers/[id]/{customer-pillow-readjust,order-build-dialog}.tsx`, the routes above, `lib/staff-orders/builds.ts` (validation), fixtures `results.mjs`, `customer-pillows.mjs`, `staff-orders.mjs`

## Acceptance criteria

- [ ] For each loading place listed above: loading a recipe whose neck support is made of 60 leaves it unanswered with 60 suggested, and the payload carries null, not 60 (one test each).
- [ ] **Use 6D+ S** sends 60; **Choose another** sends the other filling (test).
- [ ] Save is off, and names the piece, until every neck support is answered; with two, answering one is not enough (test).
- [ ] Each of the six write paths returns 400 with the PRD's message on a null, and saves with a choice (route tests). The saved row is what was sent when the recipe's differs.
- [ ] Save assignment without `placements` is refused for a recipe that holds a neck support, and still works for one that does not (route test).
- [ ] Re-opening a saved Result mix, and Re-adjusting an answered pillow, shows the answer and does not ask (tests). Loading a recipe over it asks (test).
- [ ] Changing only the filling on Result detail enables Save, and the saved snapshot has it (test).
- [ ] That Result keeps its `filling_template_id`, and the order snapshot holds the customer's filling, not the recipe's (test with the two different).
- [ ] An online shopper's hold with no staff mix is unaffected (test).
- [ ] Finish, Accept, Pay and Mark paid on a Result assigned earlier with no choice still work (test).
- [ ] Totals are identical whichever filling is chosen (test).
- [ ] Screenshots of all four surfaces, desktop and phone: suggested, no suggestion, answered.
- [ ] `reviewer` verdict recorded.

## Blocked by

- Slice 03.
