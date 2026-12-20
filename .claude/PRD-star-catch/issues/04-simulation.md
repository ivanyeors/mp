# 04 — The simulation: `lib/star-catch/`

**Issue:** not filed
**Type:** AFK
**Status:** built (merged 2026-12-20; balance as measured: first round median 1,300, flawless median 11,220; accepted, not retuned)
**Blocked by:** none
**Labels:** `enhancement`, `area:explore`

## Goal

One pure, integer-only simulation of a Star catch round that the browser plays live and the
server replays for its verdict, giving the same result bit for bit on every engine, with a
check that keeps it that way.

## What to build

Design: `../design/03-game-engineering.md` sections 1 and 2 for the structure, the PRNG, the
kinematics, the reducer and the determinism rules; `../design/05-gameplay-ux.md` section 3 for
the rules and numbers. Where they differ the PRD's *Reconciled decisions* wins. In short:

- **Files** as `03` section 1: core `rules.ts`, `prng.ts`, `field.ts`, `schedule.ts`,
  `path.ts`, `round.ts`; view `view.ts`; `version.ts`; `determinism.check.ts`; `__tests__/`.
  Not in this slice: `server.ts`, `plausible.ts`, `store.ts`.
- **Fields:** `wide` 1600 x 800, `tall` 900 x 1200.
- **Rules, version 1** (shape the `Rules` type to hold these; the `03` baseline values and its
  combo and fever fields are replaced):
  - Round 60,000 ms. `maxTaps` 600, `minTapGapMs` 20, `hitLagsMs` `[0, 16, 32, 48]`. There
    is no tap margin: a tap with `x` outside `0..w` or `y` outside `0..h` is not allowed.
  - `star`: value 10; radius 64 wide, 102 tall; first spawn at 800; next gap
    `1000 - floor(t / 125) + j`, `j` in -100..99; `life = 2800 - floor(t / 100)`; spawns only
    if `t + life <= 60000`; a line from `(x0, -r)` to `(x2, h + r)`, `x0` in 8%..92% of the
    width, `x2` within 12% of the width of `x0` and clamped to the same band.
  - `gold`: value 50; radius 50 wide, 83 tall; 5 a round, one at a seeded time in each of
    `[6000, 16000)`, `[16000, 26000)`, `[26000, 36000)`, `[36000, 46000)`, `[46000, 56000)`;
    life 1,700; a quadratic Bézier from above the top edge to below the bottom edge, control
    point up to 25% of the width to one side.
  - `rainbow`: value 150; radius 44 wide, 69 tall; 4 a round, one in each of
    `[12000, 20000)`, `[25000, 33000)`, `[38000, 46000)`, `[51000, 53500)`; life 1,100;
    `cueMs` 400; a shallow quadratic Bézier going down and across, either direction, all three
    control points inside the field, the straight distance from start to end between 1.0 and 1.2 times the field's
    shorter side (assert it with squared distances; no square root in core).
  - Tap: catches at most one alive, uncaught star in reach (the least squared distance over
    the lags, `d2 <= radius²`); rainbow before gold before star, then smallest `d2`, then
    lowest index.
  - Near miss: a tap that catches nothing but is within `2 x radius` of an alive rainbow (same
    lags). A `near` event; no effect on anything, and no lockout after it.
  - Empty tap: any other tap that catches nothing. Combo falls to the bottom of the step
    below (x1 or x2 to 0, x3 to 5, x4 to 12, x5 to 21) and taps in the next 250 ms are not
    allowed (`tapAllowed` false, so they are never recorded).
  - Combo: +1 per catch; steps at 5, 12, 21, 32 give x2, x3, x4, x5. No escape breaks a combo.
  - Stardust per catch: `value x multiplier(combo after its +1) x (2 if t < rushUntil)`.
  - A gold catch is scored like any catch (the multiplier after its +1), and then the combo
    moves up to the first step above what it was before the catch, when there is one (0 to 5,
    7 to 12, 15 to 21, 25 to 32; at 32 or more it stays at the +1).
    A rainbow catch is scored with the rush state from before it, then sets
    `rushUntil = t + 6000` (restarts, never stacks).
  - End: `end()` advances to 60,000; stars alive then are neither caught nor escaped.
  - Steady aim: with at least 20 catches,
    `20 x max(0, floor(100 x catches / (catches + emptyTaps)) - 60)`. Rainbow sweep: all 4
    caught, +1,000. `score` = catches + steady aim + sweep.
  - Rainbow loss (for the result): for each escaped rainbow, `150 x multiplier(combo at its
    end time)`; plus the stardust of every catch that was not doubled and falls in the
    6,000 ms after at least one escaped rainbow (each catch once, however many windows it is
    in); +1,000 when exactly one escaped.
- **`Result`**: `score`, `catchScore`, `steadyAim`, `sweep`, `rainbowLoss`, `caught`,
  `escaped` and `spawned` per kind (spawned = spawn time before the end), `emptyTaps`,
  `nearMisses`, `bestCombo`, `taps`. **Events**: `catch` (with points, combo, multiplier,
  rush, `d2`), `near`, `empty`, `escape`.
- **`view.ts`** (floats allowed, never imported by core): `fitField`, `fieldToView`,
  `viewToField` (round half up), `starPosF(star, eFloat)` and `starMotionF(star, eFloat)`
  giving position, velocity and constant acceleration in field units per ms (the fx module
  draws trails from them), and `fieldRect({ vw, top, floor, field })`: the field fitted (one scale, centred)
  into the region `{ left: 0, top, width: vw, height: floor - top }`, or `null` when the fitted
  field is under 220 px tall (the PRD's *Reconciled decisions*).
- **`determinism.check.ts`** as `03` section 2, including its own bad and good snippets, the
  overflow assertion from `RULES`, and `SIM_SOURCE_SHA256` over the core files.
- **Tests**: PRNG vectors; `__tests__/golden.json` and `golden.test.ts` (the cases of `03`
  section 2 adapted to these rules, less the "recorded on a real phone" case; add: the combo
  ladder and one-step drop, a gold jump at each step, a rainbow rush that restarts, near miss
  then escape, the 250 ms lockout, steady aim at its edges, the sweep, rainbow loss with one
  and with two escaped); `property.test.ts` with `fast-check` (already a dev dependency): the
  five properties of `03` section 2, plus: `score` is a multiple of 10; every round has
  exactly 5 gold and 4 rainbow; star count is 70 to 85; no rainbow point leaves the field.
- **A balance script**, not a test: `scripts/star-catch-balance.ts` plays 2,000 seeds for each
  player profile of `05` section 3 (catch rate, empty-tap rate, rainbow rate) and prints the
  totals table. Paste its output in the reply; if the "first round" median is outside 400 to
  1,000 or "flawless" outside 9,000 to 14,000, say so and do not retune.

## Acceptance criteria

- [ ] `pnpm test lib/star-catch` passes: PRNG vectors, golden vectors, properties (2,000 runs
      each).
- [ ] `pnpm checks lib/star-catch/determinism.check.ts` passes, and fails on each of its own
      bad snippets (a float literal, `Math.sin`, a bare `/`, `Date`, `%`, a comparator-less
      sort). Show one real failure by temporarily adding `Math.random()` to a core file.
- [ ] Changing any rule value without bumping `SIM_VERSION` fails the check (the source hash).
- [ ] Live equals replay: property (a) passes, and a golden case asserts the events list
      digest.
- [ ] Nothing in core imports from outside the folder; `view.ts` is not imported by core.
- [ ] Lint clean; no code comments but `ponytail:`.
