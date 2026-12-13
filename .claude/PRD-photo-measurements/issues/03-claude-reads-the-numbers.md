# 03 — Approach 1: Claude reads the four numbers

**Issue:** [#568](https://github.com/ivanyeors/mp/issues/568) · **Parent:** [#565](https://github.com/ivanyeors/mp/issues/565)
**Type:** AFK
**Status:** not started
**Blocked by:** 02
**Labels:** `enhancement`, `backlog`, `area:admin`

## Goal

The simplest approach, scored: Claude is shown both photos and the configurator's definitions and
answers four numbers in inches. The demo: `pnpm ai:eval-measurements --approach=read` on the 200
test fittings, about $5.

## What to build

- One Claude call per fitting with the back and side photos, the four definitions in the
  configurator's own words (PRD, *How a photo becomes four measurements*), and a structured
  answer: each measurement in inches, or "can't see" with a reason (a collar over the neck, the
  head cut off).
- The same call path and client as the Sizing photo check (`lib/ai/photo-screening.ts`), so the
  trial measures what production would run. The model and effort are options, defaulting to the
  most capable model at its default effort.
- Cost and time per fitting from the API's usage, priced by `EVAL_PRICES_PER_MTOK`.

## Acceptance criteria

- [ ] An answer outside the schema counts as a miss in the report, never as a number.
- [ ] Unit tests use the fake Claude (`lib/ai/__tests__/fake-claude.ts`); only the CLI calls the
  real API.
- [ ] The report states how many fittings Claude declined and why, beside the errors.
