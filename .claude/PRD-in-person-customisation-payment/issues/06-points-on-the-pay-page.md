# 06: Points on the pay page

Parent: `../in-person-customisation-payment-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: 04. Money path: reviewer required. Use the statechart skill.

## Build
Everything in the PRD bullet *Points are used on the customer's own phone*. Notes from the audit (confirm in source):
- `reserve_points` needs `points_spent` on a pending Order of the same Customer; the Order's `discount_amount`, `points_discount`, `tax_amount`, `total` must be recomputed together, an open Checkout expired first (`lib/staff-orders/checkout.ts` reuses open sessions; `lib/stripe/reconcile.ts` checks the total).
- Cap base here excludes service lines and shipping.
- Release on cancel and link expiry (`lib/staff-orders/expire.ts`, the webhook's expired branch skips Staff orders); `release_stale_point_reservations` skips an Order whose Payment link is live. Mark as paid on an Order with points reserved settles at the reduced total and keeps them spent.
- Only for Orders made by slice 02 (they carry `result_id`); other Staff orders stay without points.
- Prompt shown only when the Order's Customer could spend (or is an unclaimed Migrated customer). Inline `LoginForm` with `nextPath` back to the pay page. *Skip and pay* always.
- Terms and copy (`lib/points/terms.ts`, `spend.ts`): updated wording, effective 30 days after notice; gate the feature on that date so it cannot be used earlier. The owner sets the notice date: leave it as one named setting.

## Acceptance
- Tests: total with points equals the shop checkout's for the same goods; another account refused; a Checkout opened before points cannot settle at the old amount; points return on cancel and expiry, once; sweep leaves a live link alone; no prompt when nothing to spend; refused before the effective date.
- Statechart of reserve / release / pay / mark paid with no double spend or double release.
- Preview screenshots on a phone: prompt, signed in with points applied, wrong account.
