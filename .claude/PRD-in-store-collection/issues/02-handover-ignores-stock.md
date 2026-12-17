# 02: Handover at payment ignores the stock count

Parent: `../in-store-collection-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: none. Money path: reviewer required.

## Build
- `lib/staff-orders/from-result.ts` (about line 189): `handOverOnPayment` is true when the
  shipping address is Self-collect and no member is a Pre-order. Delete the
  `inventory_balances` read and the `findStockShortages` condition there (and anything left
  unused by that). Settlement (`lib/staff-orders/result-settlement.ts`) is not changed.
- Confirm in `lib/ecommerce/inventory-deduction.ts` and the migrations that taking stock for
  such an Order succeeds when `on_hand` is short and leaves it negative; a test pins it.
- Update `docs/adr/0066-in-person-customisation-paid-at-the-counter.md` (the handover rule, as
  an amendment dated 2026-12-17, owner decision "in store, stock can go negative") and the
  Self-collect entry in `CONTEXT.md`. Read `docs/data-flows/purchases-to-inventory.md` and
  update it if it states the old rule.
- Do not edit `lib/admin-docs/**`, `lib/ecommerce/fulfilment.ts` or the Order page: slice 01
  owns those. If the Staff help states the stock condition, say so in your reply.

## Acceptance
- Test: a Self-collect Staff-device customisation whose build is short of stock gets
  `hand_over_on_payment = true`, and paying it marks it delivered at the paid time.
- Test: a Self-collect Pre-order and a Ship order still get `false`.
- Test: stock taken for a short build leaves `on_hand` negative and does not fail or flag the
  Order as unpaid.
- The existing tests that asserted the stock condition are changed, not deleted without a
  replacement.
