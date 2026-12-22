# Slice 03: Ask for the filling in the picker; Configure templates

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 1, 5

## What to build

- After Neck support → size, the bloom shows the filling families again under "Which filling is this one made of?". All active fillings, every size, altered ones included; no accessories. None is marked usual or pre-selected. The piece is placed only on the second pick. Escape or the centre goes back one ring; closing places nothing.
- One shared implementation for both pickers: the x-ray (`addToCell`) and the Cross-section (`addHere`).
- Selected neck support: **Change filling** in the Section controls, on desktop and phone. Undo restores the previous choice.
- Labels: "Neck M · 6D+ S" on chips, cut, pack list, insert order and screen-reader names; "filling not chosen" in amber with an icon, not colour alone.
- Removing a pack-list line removes only pieces of that Item and filling.
- Configure: create and save a template pass `requireNeckFilling`, and so does save-as-template in `app/api/mp-config/assist/route.ts`. The template list marks recipes with one not chosen. The 39 existing recipes (44 with the new defaults) are not backfilled: each is answered the next time it is saved (decision 8). Changing only a recipe's name or keys, with no Placements sent, does not ask.
- Deleting a filling Item: `lib/inventory/item-uses.ts` lists recipes that use it inside a neck support, and removing the use sets the choice to null.

## Files

`components/spatial/{xray-pillow,xray-cross-section,xray-section-dock,xray-pack-list,insert-order-list}.tsx`, `lib/spatial-fillings/filling-groups.ts`, `lib/configurator/staff-assist.ts`, `app/[lang]/settings/inventory/configure/**`, `lib/inventory/item-uses.ts`, `.claude/skills/preview/fixtures/filling-templates.mjs`

## Acceptance criteria

- [ ] Component test for each of XS, S, M and L: picking the size alone changes no Placement; picking a filling next adds exactly one with both ids.
- [ ] Component test: Escape on the second ring returns to the first and places nothing.
- [ ] The same two tests pass for the Cross-section picker.
- [ ] An ordinary filling and an Ear Comfort Pad are still placed with one pick (test).
- [ ] Template save with a null choice returns 400 with the PRD's message; with a choice it saves (route test).
- [ ] A save that sends no Placements still works on a recipe with no choice (route test).
- [ ] Opening an existing template with no choice renders, and shows "filling not chosen" (test).
- [ ] Removing one of two neck-support lines leaves the other (test).
- [ ] Deleting a filling used only inside a neck support lists that recipe; confirming keeps the piece and clears its choice (test).
- [ ] Screenshots, desktop and 390 px: first ring, second ring, placed piece, not chosen, Change filling.

## Blocked by

- Slice 02.
- **Release:** promote together with slice 04, not before it. Otherwise a recipe's new choice is copied into customers' pillows without asking.
