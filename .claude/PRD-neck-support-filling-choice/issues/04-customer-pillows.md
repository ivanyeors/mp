# Slice 04: Ask on a customer's pillow

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 2, 5
Owner review: **money** (hold, staff orders)

## What to build

Written for decisions 1A and 2A.

- Staff assist, Result detail, Re-adjust and staff Create order show the choice from the loaded template and let Staff change it with slice 03's control.
- `requireNeckFilling` on assign, filling-mix, reconfigure, Re-adjust, hold with a staff mix, and staff order builds.
- The client says which piece needs a filling before sending, and the server refuses regardless.
- "Unsaved changes" sees a change of filling alone: `mixDirty` on Result detail, and the equivalents on Re-adjust and staff order. Use a stricter comparison beside `placementsExactMatch`, not a change to it.
- A changed filling keeps `filling_template_id` and the template's name. No path swaps the snapshot for the template's rows.
- Re-adjust's change summary lists a changed neck-support filling.

If 1B: loading a template into a customer's pillow clears the choice and shows the recipe's as a suggestion. If 2B: change `canonicalizePlacements` as the PRD describes, and compare Unpromoted against both forms.

## Files

`components/configurator/staff-assist-panel.tsx`, `app/[lang]/mp-config/mp-config-client.tsx`, `app/[lang]/settings/results/[id]/result-detail-client.tsx`, `app/[lang]/settings/customers/[id]/{customer-pillow-readjust,order-build-dialog}.tsx`, the routes above, `lib/staff-orders/builds.ts`, fixtures `results.mjs`, `customer-pillows.mjs`, `staff-orders.mjs`

## Acceptance criteria

- [ ] Each of the six write paths returns 400 with the PRD's message on a null choice, and saves with one (route tests).
- [ ] Changing only the filling on Result detail enables Save, and the saved snapshot has the new filling (test).
- [ ] That Result keeps its `filling_template_id`, and the order snapshot holds the customer's filling, not the template's (test with the two different).
- [ ] An online shopper's customisation with no staff mix is unaffected, even when the recommended template has no choice (test).
- [ ] Accept, Pay and Mark paid on a Result assigned earlier with no choice still work (test).
- [ ] Totals are identical whichever filling is chosen (test).
- [ ] Screenshots of all four surfaces, desktop and phone.
- [ ] `reviewer` verdict recorded.

## Blocked by

- Slice 03. Decisions 1 and 2.
