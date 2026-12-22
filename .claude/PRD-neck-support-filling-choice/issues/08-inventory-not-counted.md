# Slice 08: Inventory stops counting neck supports

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 4

## What to build

Written for decision 7A or 7C.

- Neck supports stay on the Inventory page (rename, image, prices, Usual filling, add to Products) and show "Made from fillings, not counted" in place of a number. The family header leaves out "N on hand".
- No Stock in for them. `receiveStock`, opening stock in `addInventoryItem`, the multi-line stock-in save, and `setThreshold` refuse on the server. (`setThreshold` has no screen today, and no low-stock view exists.)
- The Telegram stock lookup answers in the same words.
- No ledger row is written here; the old counts are settled in slice 10.

If 7B: keep the count visible as "finished, use first", and make the resolver take from it while it is above zero. That is a new rule in slices 05 and 06, so re-plan before building.

## Files

`app/[lang]/settings/inventory/{page.tsx,actions.ts}`, `app/api/telegram/webhook/route.ts`

## Acceptance criteria

- [ ] The page shows no count and no Stock in for the four sizes; an Ear Comfort Pad still has both (component test).
- [ ] Each refused action errors for item 62 and works for item 41 (tests).
- [ ] A multi-line Stock in that includes 62 is refused as a whole and writes no row (test).
- [ ] The Telegram reply for 62 has no number (test).
- [ ] Screenshot of the Accessories group.

## Blocked by

- Slice 06. Decision 7.
