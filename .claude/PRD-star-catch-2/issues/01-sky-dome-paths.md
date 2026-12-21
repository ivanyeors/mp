# 01 — Stars fly a sky dome and set on the horizon (simulation version 2)

**Type:** AFK. **Blocked by:** none. **Branch:** `prd/star-catch-2/01-sky-dome-paths`.

## Goal

Stars move as if across the inside of a sky dome: from high in the sky, in a random direction,
bending down to set on the horizon. Ordinary stars vary their speed; gold and rainbow stars are
very fast, like real shooting stars. Scoring stays exact and server-replayed.

## What to build

- **Paths (core, `lib/star-catch/schedule.ts`, `path.ts`, `rules.ts`).** Every kind (star, gold,
  rainbow) starts in the upper sky: along the top edge, on either side edge in its upper part, or
  high inside the sky. The start and the direction are seeded and random; the end is always on the
  horizon line at a seeded x. The path is a curve (a quadratic Bézier is enough, as rainbows use
  now) that reads as dome motion: more sideways high up, turning downward towards the horizon, like
  the owner's reference curves (some long sweeps from a side, some near-vertical drops, none going
  up). A path may leave the field sideways only if it comes back; it ends on the horizon.
- **The horizon.** Find where the sea horizon is drawn relative to the field rectangle
  (`hooks/use-star-catch.ts` `fieldRect`, the scene in `components/explore/explore-scene.ts`) at
  1440x900 and 390x844. Stars must set where the eye sees the horizon (the line just above the
  island in the owner's screenshot). If that is the field's bottom edge, end there; if not, end on
  the line that is, and say how you found it.
- **Perspective.** A star is drawn smaller and dimmer as it nears the horizon (down to roughly 55
  to 65% of its size at the top), and fades out as it sets. Its hit radius follows the drawn size,
  computed in core with integers, so a tap that visibly lands on a star catches it and one that
  visibly misses does not. Optionally ease the timing so motion slows slightly as the star recedes
  (foreshortening), only if it stays readable at the new speeds.
- **Speeds** (PRD decision 2): each ordinary star its own seeded life, slow to quick, most in the
  middle, the pace still tightening a little over the round; gold and rainbow very fast with a
  random life above a fast floor; rainbows keep a twinkle cue before they spawn, and give gold a
  short cue too if it is otherwise uncatchable for a person. Keep roughly today's counts per round
  (about 75 to 80 ordinary, 5 gold, 4 rainbow), every star ending by 60 s.
- **Version 2.** `SIM_VERSION = 2`, `BOARD_VERSIONS = [2]`, new `SIM_SOURCE_SHA256`, a version 2
  golden file. Version 1 must stay re-derivable: `AUDIT_SIMS` (or what replaces it) replays a
  version 1 row with version 1 behaviour, and the version 1 golden still passes. Choose the
  structure (a frozen v1 core, or behaviour selected by the rules) and say why.
- **Integers.** Every intermediate value stays a safe integer for every life, coordinate and
  control point the rules allow; prove it with a test over the extremes. `determinism.check.ts`
  keeps passing (extend it if the new rules need new invariants, e.g. every end on the horizon).
- **The view (`lib/star-catch/view.ts`) and the drawing (`components/explore/star-catch-fx.ts`,
  `components/explore/star-catch/bridge.ts`).** `starPosF`/`starMotionF` match the core path exactly
  under the new timing; trails, the absorb, the cue twinkle and the escape fade follow the new
  paths, sizes and speeds. Fast gold and rainbow stars read as streaks (a longer trail), not dots.
- **Plausibility and bots.** Re-run the honest bots in `lib/star-catch/__tests__/` against version
  2: an honest human-speed player must not trip `plausibilityFlags`, and the cheating scenarios
  must still be refused. Report the new balance (median totals of the existing bot profiles), as
  slice 04 of the Star catch PRD did.
- **Not here:** the turquoise star (slice 03), the card (02, 05).

## Acceptance criteria

1. For many seeds on both fields: every star's path ends on the horizon line, never moves upward,
   and starts in the upper sky; directions are spread (some from each side, some from the top).
2. Ordinary star lives spread across the slow to quick range; gold and rainbow lives are random
   above their floors and below the slowest ordinary star's.
3. The hit radius shrinks with the drawn size towards the horizon; a tap on the drawn star at any
   point of its path catches it (a test that maps view to field and back).
4. A stored version 1 run still audits as matching; a version 2 golden is written and checked.
5. `determinism.check.ts`, `pnpm lint`, `pnpm typecheck` and the Star catch tests pass.
6. Screenshots of a live round at 1440x900 and 390x844 showing stars in flight from several
   directions, near the horizon smaller, and a gold or rainbow streak.
