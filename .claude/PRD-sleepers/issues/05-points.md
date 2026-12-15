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
- One database function grants it, in the same transaction as the Customer's Save (slice 04's
  action, the only caller): when the unit has no `points_ledger_id` yet, the Order is paid, the
  unit is not returned, Points are enabled and the Customer is not a partner. The note names the
  order. Nothing else grants it: not a Staff answer, not a Result's **Pillow for** answer, not a
  job.
- `lib/points/kinds.ts`: the kind and its label, *Named a pillow or bolster*.
- Account: beside *Who is this for?* on a unit not yet paid for, "Earn 10 points" (the amount read from settings; hidden
  when Points are off or the caller is a partner). After the answer, the points earned.
- The points terms (`lib/points/terms.ts`) gain the rule; check whether that needs a new terms
  version before changing the text.
- Settings → Discounts → Points: the amount is editable beside the other amounts.

## Acceptance criteria

- [ ] Check: answering a unit twice, or two requests at once, writes one ledger entry.
- [ ] Check: *Me* earns the same as a name.
- [ ] Check: save, remove, save again writes one entry; so does save, change, save.
- [ ] Check: a unit Staff named first still pays the Customer's first Save, once.
- [ ] Check: a second order's pillow pays again.
- [ ] Check: a Staff answer, a Result's carried answer, an unpaid order, a returned unit, a partner, and
      Points switched off each write no entry.
- [ ] Check: the entry does not move the **Milestone bonus** progress.
- [ ] The Staff points card and the Profile's ledger show the entry with its label.
- [ ] `reviewer` verdict recorded in the pull request.
