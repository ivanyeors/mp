# 02: A Staff-device Result becomes an unpaid Order

Parent: `../in-person-customisation-payment-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: 01, 07. Money path: reviewer required. Use the statechart skill.

## Build
- `createOrderFromResult` (in `lib/staff-orders/` or beside it): from a Staff-device Result with Staff's fillings, cover and case, make a pending Staff order with `result_id`: build line(s) with the ADR 0057/0058 snapshot, add-ons, service lines, the Result's Discount code, shipping, tax. A Paired build is one Order with two build lines. Staff only; refuses a Result with a hold, an Order, or source partner / staff_assisted.
- The total must equal what the Result's own pricer (`loadAssignedBuild` / `priceResult`) gives. Costings only.
- Settlement (link payment and Mark as paid) must do every step `app/api/results/[id]/accept/route.ts` does after capture: list them from the source (ledger, stock, coupon count, Customer, Sleepers, in-store handover delivered stamp, label scheduling, analytics visit, confirmation email, Result status) and run each, once.
- Result lifecycle: shows awaiting payment with its Order; becomes captured when the Order is paid; payable again when the Order is cancelled or expires. Any migration goes in `supabase/migrations` and is listed in the report for the owner to apply.

## Acceptance
- Test: quote equals the Result price for pillow, bolster, paired, with a Discount code and add-ons.
- One test per accept step on the new path, for both link payment and mark paid.
- Statechart (Result x Order): no reachable state with both a hold and this Order, none settled twice; cancelled and expired free the Result. Include the report.
- Existing accept, staff-orders and paired-build tests still pass.
