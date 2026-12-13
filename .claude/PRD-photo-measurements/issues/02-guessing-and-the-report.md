# 02 — Guessing baselines and the shared report

**Issue:** [#567](https://github.com/ivanyeors/mp/issues/567) · **Parent:** [#565](https://github.com/ivanyeors/mp/issues/565)
**Type:** AFK
**Status:** not started
**Blocked by:** 01
**Labels:** `enhancement`, `backlog`, `area:admin`

## Goal

The scoring every approach goes through, proven first on the free approaches: guessing. The demo:
`pnpm ai:eval-measurements --approach=guess` prints, for each measurement, how far guessing is
from Staff's tape, which is the bar the photos have to beat.

## What to build

- `lib/ai/photo-measurements-eval.ts`, pure and tested, holding:
  - **An approach** as one shape: given a fitting from the manifest, four estimates in inches
    (each may be missing, with a reason), the points it marked if any, and what it cost.
  - **Errors per measurement:** the typical error (median absolute), the 90th percentile, the
    share more than 1.5 in out (3 in for shoulder length), each with an interval for how few
    fittings there are, and the floor that half-inch rounding alone sets.
  - **The recommendation check:** the four numbers converted with `inchesToCm`
    (`lib/rules-engine/units.ts`) and run through `evaluate()` (`lib/rules-engine/evaluate.ts`)
    on the latest published Mpillow Rule graph, once with Staff's numbers and once with the
    estimates, every other input held at one fixed set of answers. Reported as how often the
    size, and the size and Filling Template together, come out the same.
  - **The wrong-number test:** each test fitting run again with one number changed by 1, 2 and
    3 in, and as if typed in centimetres. Reported as how many the estimate flags and how many
    correct numbers it wrongly flags, at a few thresholds.
- **Two guessing approaches**, fitted on the training split only:
  - the training median for every measurement;
  - each measurement from the customer's other three, by a straight-line fit (head to back from
    neck to back is the strong one, PRD table).
- **The report:** a Markdown file in `.scratch/photo-measurements/`, one table per approach plus
  the side-by-side summary, and the cost and time per fitting. The Staff group set aside in slice
  01 is scored separately.
- The CLI (`scripts/eval-photo-measurements.ts`, `pnpm ai:eval-measurements`) with
  `--approach`, `--limit` and `--dry-run`, following `scripts/eval-photo-screening.ts`.

## Acceptance criteria

- [ ] Guessing's errors on the test split match the spreads in the PRD's table to within a
  tenth of an inch; if not, find out why before slice 03.
- [ ] The scoring is pure, and tested with made-up fittings whose answers are known.
- [ ] The Rule graph is read, never written.
- [ ] The report shows the rounding floor beside every error.
