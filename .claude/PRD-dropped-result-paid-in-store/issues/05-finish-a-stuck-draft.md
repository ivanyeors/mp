# 05 — Finish a stuck Draft by hand, so it can be recorded as paid in store

**Issue:** not filed
**Type:** AFK, money
**Status:** built
**Blocked by:** 04
**Labels:** `enhancement`, `area:admin`

## Goal

The owner (2026-12-20): "some dropped results also doesnt show the amount, can we get another
worker to find a way to allow staff to manually 'finish' the customisation flow, because there are
some scenarios where the customization gets stuck and they have to move on to manually pay."

Results > *Dropped* showed in-store rows reading "Not sized yet", "Saw their recommendation", "—":
**Draft Results** (`status` null) from a Staff device whose customer paid at the counter. This
slice brings "Finishing a build that cannot be priced" (the PRD's *Out of scope*) and *Stopped at …*
(owner decision 1) in scope. ADR 0069, amended 2026-12-20.

## What was built

- `finishesDraft` (`lib/results/dropped-assignment.ts`): a Draft on *Dropped*, no card hold, no
  Order, not an Assist link (`staff_assisted`) or Partner-assisted (`attribution_source = assist`)
  one, and one that held would still be on *Dropped*.
- Results row menu: *Finish customisation…* opens `/settings/results/<id>?finish=1#assignment`.
- Result page: a Draft shows a *Finish customisation* card; pressing it (or arriving from the row
  menu) shows the existing assignment panel.
- `POST /api/results/[id]/assign` takes such a Draft: writes `held` with the build and the price from
  Costings, keeps `assigned_at` empty, emails no one, claims on `status is null` and `updated_at`.
  The Result reads *Saved, not bought*; record-as-paid then works unchanged.
- An unfinished Draft's record-as-paid refusal tells Staff to finish it first.

## Acceptance criteria

- [x] Row menu offers *Finish customisation…* on a Draft on *Dropped*, not on an Assist link,
  Partner-assisted, other Dropped reason, or finished one (`results-paid-in-store.test.tsx`).
- [x] Staff choose the build in the existing panel; a Draft with no measurements and an Mbolster
  Draft finish too (`paired-build.e2e.test.ts`, `result-detail-finish-draft.test.tsx`).
- [x] After saving: build and price saved, stays *Dropped* as *Saved, not bought*, no email, no card
  hold, row shows the amount (`paired-build.e2e.test.ts`, `finish-draft.test.ts`).
- [x] A finished Draft is offered and recorded as paid like *Saved, not bought*; an unfinished one is
  refused with "finish it first" (`dropped-paid-in-store.test.ts`, `finish-draft.test.ts`).
- [x] No new status.
- [x] A Paired build is offered record-as-paid only once both builds are finished.
- [x] A finished Draft gets no Draft reminder and the configurator cannot overwrite it.
- [x] *Cancelled*, *Declined* and *Hold expired* with a card hold are unchanged.
