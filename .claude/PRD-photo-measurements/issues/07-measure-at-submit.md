# 07 — Measure the Sizing photos when a Result is submitted

**Issue:** [#572](https://github.com/ivanyeors/mp/issues/572) · **Parent:** [#565](https://github.com/ivanyeors/mp/issues/565)
**Type:** AFK
**Status:** built only if slice 06 passes
**Blocked by:** 06
**Labels:** `enhancement`, `backlog`, `area:admin`

## Goal

Every submitted Mpillow **Result** with a passed front and side **Sizing photo** gets the photo's
reading of the measurements that passed the trial, stored for Staff. The demo: submit a Result in
the configurator with both photos, and a row of estimates appears for it within a minute, without
the submit being any slower.

## What to build

- **The ADR** from slice 06, first.
- **A table,** e.g. `sizing_photo_measurements`: the Result id, the approach and its version
  (the formula's fitted numbers included), each passed measurement's estimate in centimetres
  (canonical storage stays cm) or why it is missing, the marked points, the cost, and when it
  ran. RLS on, no policy: the service role only, like `customer_fittings`.
- **The run:** after the submit has answered, in the background, read both photos the way
  ADR 0059's server reader does (from the database while they wait to move, else from Drive),
  and run the approach slice 06 chose.
  - It never blocks, slows or fails the submit. A failure leaves no row and is logged.
  - Only photos whose `screening_status` is `passed`.
  - A retaken photo runs it again; the newest row is the one shown.
- **Never** written onto the Result's own measurements, and never read by the Rules Engine.

## Acceptance criteria

- [ ] Tests with the fake Claude cover: both photos passed, one missing, one unchecked, the call
  failing, a retake.
- [ ] Submitting is no slower with this on (measured, before and after).
- [ ] The migration is applied before the code that writes it is deployed.
- [ ] `./scripts/graphify update .` run and `graphify-out/` committed with the change.
