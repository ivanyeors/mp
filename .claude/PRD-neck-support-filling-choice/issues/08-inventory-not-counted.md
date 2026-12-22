# Slice 08: Inventory stops counting neck supports

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 4

## What to build

Decision 7: not separate stock.

- Neck supports stay on the Inventory page (rename, image, cost) and show "Made from fillings, not counted" in place of a number. The family header leaves out "N on hand". No Push button.
- No Stock in and no loose Stock out for them. `receiveStock`, opening stock in `addInventoryItem`, the multi-line stock-in save, `setThreshold`, `sellPart` and the `parts` of `sellCart` refuse on the server. The Custom pillow drawer does not offer one. Stock out from a recipe is unaffected (slice 05).
- The Telegram stock lookup answers in the same words.
- No ledger row is written here; the old counts are written off in slice 10.
- Update `docs/data-flows/inventory.md`.

## Files

`app/[lang]/settings/inventory/{page.tsx,actions.ts}`, `app/api/telegram/webhook/route.ts`

## Acceptance criteria

- [ ] The page shows no count, Stock in, loose Stock out or Push for the four sizes; an Ear Comfort Pad still has all of them (component test).
- [ ] Each refused action errors for item 62 and works for item 41 (tests).
- [ ] A multi-line Stock in or Stock out that includes 62 is refused as a whole and writes no row (test).
- [ ] The Telegram reply for 62 has no number (test).
- [ ] Screenshot of the Accessories group.

## Blocked by

- Slice 05 (both edit the Inventory page and its actions, and stock must follow the filling before the count goes) and slice 06 (`soldOnItsOwn`).
