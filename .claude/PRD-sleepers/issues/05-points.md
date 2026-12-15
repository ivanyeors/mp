# 05 — 10 points per pillow or bolster named

**Issue:** not filed
**Type:** AFK, owner review (`supabase/`, Points); second check by the `reviewer` subagent
**Status:** specified, not started
**Blocked by:** 04
**Labels:** `enhancement`, `area:points`

## Goal

The Customer is told they earn 10 points for saying who a pillow or bolster is for, and gets
them once per unit.

## What to build

- Migration: `pillow_named` added to the `points_ledger` kind check and to the positive-sign
  constraint; `order_item_sleepers.points_ledger_id` null, so a unit can be paid once;
  `points_name_pillow` read by `points_settings()` (default 10).
- One database function grants it, in the same transaction as the answer: when the row is the
  Customer's own first answer for the unit, the Order is paid, the unit is not returned, Points
  are enabled and the Customer is not a partner. The note names the order.
- A **Pillow for** answer carried from a Result is granted the same way when its Order is paid.
  `ponytail:` if that would mean a write on the checkout path, grant it instead from the daily
  points job, and say so in the pull request.
- `lib/points/kinds.ts`: the kind and its label, *Named a pillow or bolster*.
- Account: beside *Who is this for?*, "Earn 10 points" (the amount read from settings; hidden
  when Points are off or the caller is a partner). After the answer, the points earned.
- The points terms (`lib/points/terms.ts`) gain the rule; check whether that needs a new terms
  version before changing the text.
- Settings → Discounts → Points: the amount is editable beside the other amounts.

## Acceptance criteria

- [ ] Check: answering a unit twice, or two requests at once, writes one ledger entry.
- [ ] Check: *Me* earns the same as a name.
- [ ] Check: a Staff answer, a changed answer, an unpaid order, a returned unit, a partner, and
      Points switched off each write no entry.
- [ ] Check: the entry does not move the **Milestone bonus** progress.
- [ ] The Staff points card and the Profile's ledger show the entry with its label.
- [ ] `reviewer` verdict recorded in the pull request.
