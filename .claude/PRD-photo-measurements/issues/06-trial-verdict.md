# 06 — The verdict: one report, the owner's go or no-go

**Issue:** [#571](https://github.com/ivanyeors/mp/issues/571) · **Parent:** [#565](https://github.com/ivanyeors/mp/issues/565)
**Type:** HITL
**Status:** not started
**Blocked by:** 03, 04, 05
**Labels:** `backlog`, `area:admin`

## Goal

The owner decides, from one page, whether photo measurements go ahead, with which approach, and
for which of the four measurements.

## What to do

- Run every approach on the test split and put the side-by-side summary at the top of one
  report: per measurement, guessing against each approach, against the proposed pass bar (PRD,
  *The pass bar*).
- If an approach that uses Claude passes, run it once more on a cheaper model. Stage 2 uses the
  cheapest one that passes.
- Show the owner the twenty overlays from slices 04 and 05. A number nobody can see the reason
  for is not trusted.
- **The owner decides:**
  1. the pass bar, as proposed or changed;
  2. go or no-go, and for which measurements;
  3. the gap at which slice 08 flags a customer's number, from the wrong-number test's catch and
     false-alarm rates.
- Write the decisions into the PRD. On a go, write the ADR that slice 07 builds to.
- Keep `pnpm ai:eval-measurements` working, so it can be run again before any change of model,
  prompt or formula, like the other evals.

## Acceptance criteria

- [ ] The report says plainly which measurements passed and which failed, with the reason.
- [ ] The decision and its date are in the PRD.
- [ ] On a no-go, slices 07 and 08 are marked *not to be built*, with the reason.
