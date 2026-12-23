# Slice 09: Orders, Profile and pillow sheet name the filling

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 3, 8

## What to build

- Order detail: build and filling lines read "Cervical Neck Support (M), made of 6D+ S". Fulfilment sees it without opening the x-ray. Staff see "filling not chosen" on older pillow builds, and the timeline line slice 05 writes when a sale took no filling.
- `NamedBuildLine` and staff `filling_lines` store the made-of name at the time of sale, so a later rename does not change an old Order.
- Assign's summary for Staff uses the same words.
- Profile, the Account home tile and the pillow sheet PDF show "Neck M · 6D+ S" when known and "Neck M" when not. Section steps and the filling list both do.
- Customer loaders fetch the made-of Item, so no "Item #60" appears.

## Files

`app/[lang]/settings/orders/[id]/order-detail-client.tsx`, `lib/results/order-build-snapshot.ts`, `lib/staff-orders/builds.ts` (naming only), `lib/customer-pillow/{sheet,load,view}.ts`, `components/customer-pillow/**`, `components/account/{pillow-card.tsx,home/pillows-tile.tsx}`

## Acceptance criteria

- [ ] Sheet: two neck supports of one size and different fillings are two lines (test).
- [ ] Sheet and Profile never contain "not chosen" or "Item #" when a choice is missing or its filling is retired (test).
- [ ] A past Order or Result with a neck support bought on its own still opens and names it (test).
- [ ] An Order saved before this change still opens (test with an old snapshot).
- [ ] No cost reaches a customer-facing payload (existing tests).
- [ ] Screenshots: Order detail, Profile card, and the PDF page.

## Blocked by

- Slice 02. Labels come from slice 03 if it lands first; otherwise this slice adds the shared label function and 03 uses it.
