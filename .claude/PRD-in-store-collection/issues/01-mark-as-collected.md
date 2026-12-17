# 01: Mark as collected

Parent: `../in-store-collection-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: none.

## Build
- `markOrderCollected(admin, orderId)` beside `markOrderShipped` in `lib/ecommerce/fulfilment.ts`.
  It refuses an Order that is unpaid, cancelled, already delivered, or not Self-collect
  (`isSelfCollectAddress`, `lib/shipping/self-collect.ts`). Otherwise it sets `status = delivered`
  and `delivered_at = now` with a guarded update (a second tap or a race changes nothing and
  writes no second event), runs `whyStatusChangeRefused` and `deductStockWhenSold` as
  `markOrderShipped` does, and inserts one `order_timeline` event `order_collected`:
  "Collected by the customer at {studio name}." It sends no email.
- A route beside `app/api/shop/orders/[id]/fulfill/route.ts` with the same permission check.
- Order page (`app/[lang]/settings/orders/[id]/order-detail-client.tsx`, Fulfillment card): a paid
  Self-collect Order that is not delivered or cancelled shows **Mark as collected** (a confirm
  dialog with no fields) in place of Mark as shipped. Once delivered, neither shows. Courier
  Orders are unchanged. The decision of which button shows is a pure function with a test.
- The timeline renders the new event like the other fulfilment events.
- Update the Staff help in `lib/admin-docs/staff-orders.ts` (and its test) for the new button.
  Do not edit `lib/staff-orders/**`, `docs/adr/` or `CONTEXT.md`: slice 02 owns those.

## Acceptance
- Test: paid Self-collect shows Mark as collected and not Mark as shipped; a paid courier Order
  the reverse; unpaid, delivered and cancelled show neither collected button.
- Test: the tap sets `delivered` and `delivered_at`, writes exactly one `order_collected` event
  and sends no email; a second tap is refused and writes nothing.
- Test: a courier Order and an unpaid Order are refused by the route's function.
- Preview screenshots of a paid Self-collect Order page before and after the tap, and the
  confirm dialog, desktop and phone.
