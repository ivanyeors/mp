# 02 — The island in the centre, the hero text gone

**Issue:** not filed
**Type:** AFK
**Status:** built (merged 2026-12-20)
**Blocked by:** none
**Labels:** `enhancement`, `area:explore`

## Goal

`/explore` shows a small island alone in the middle of the sea, wholly under the horizon, with
an empty sky above it. The hero text is gone; "Enter Mpillow" is a pill in the header.

## What to build

Design: `../design/01-concept-art.md` sections 1, 2 and 3 (and the PRD's *Reconciled
decisions*). Every number there was read off the real page; build to them, then look.

**Scene (`components/explore/explore-scene.ts`)**

- `layout()`: the new `scale`, `SUNK`, `frontZ` and `cliff.position` of section 1; `CLIFF_Z`
  and `halfWidth` go. Keep `uLandOrigin`, `uLandInv` and `uSeaY` in step with them.
- The sun and moon wheel: `wheel.x` 0.5 in landscape, the new `wheel.ry` in portrait.
- The island (section 2): `RIDGE` becomes the knoll; `SEEN` and its four tests go; new lawn
  and fringe counts; the new reed list; tufts and leaf clumps skip any spot within 0.6 of
  C = (0.45, 0.8).
- The waterline (it was never on screen): the foam ring per bluff and the wet band in
  `ROCK_FRAG`. Static under reduced motion.
- Wind lines 2 and 4 move to the new `y` values.
- New on `ExploreScene`: `horizonY(): number` (CSS px from the top) and
  `portrait(): boolean`, for the game's field. Nothing else is added to the interface here.
- Export the walk data the sheep will need as plain constants beside the scene's tables:
  `ISLAND_CENTRE`, `WAYPOINTS` (id, x, z, use, links) and a `walkable(x, z)` function with the
  clearances of section 2. No sheep in this slice.

**Overlay (`components/explore/explore-experience.tsx`)**

- Remove the hero block in both states. After the launch: keep a visually hidden
  `<h1>Mpillow is now live</h1>`; the header's right side holds the "Enter Mpillow" pill
  (`links.home`) and the account link; the "Sign up or sign in" button beside the old hero
  button goes (the header's "Sign in" opens the same popup).
- Before the launch: the "Home page" pill in the same slot and the compact launch strip of
  section 3 (heading, timer with `role="timer"`, launch label, the claim button with today's
  labels and handler, the progress bar when `canClaim`). The launch has passed, so this state
  is checked by tests only.
- The flower float anchors move to the new island (`innerWidth * 0.36, innerHeight * 0.63`, or
  `0.27, 0.71` in portrait).
- This file has 9 suppressed `mp/no-effect` findings; the count must not grow and
  `eslint-suppressions.json` may not be edited. Add no effect here.

**Tests and checks**

- Update `components/explore/__tests__/explore-experience.test.tsx`: after the launch there is
  no "The wait is over", no "Our new home is open", and exactly one link "Enter Mpillow" to the
  locale home, inside the header; before the launch the countdown, launch label, claim button
  and a "Home page" link are present. Keep every other test passing.
- `components/explore/explore-installed-app.check.ts` and `explore-resize.check.ts` still pass
  (the `<main>` and overlay class strings they match must stay).
- A unit test for the pure layout numbers: extract the scale and position maths into a pure
  exported function and assert the table of section 1 (1440x900, 1280x600, 390x844, 1024x768,
  768x1024, 360x640) to 3 decimals; assert every `WAYPOINTS` link keeps the clearances and
  every waypoint is `walkable`.

## Acceptance criteria

- [ ] `preview shoot` of `/explore?launched=1` at 1440x900, 1280x600 and 390x844, by day and at
      `?hour=22`: the island is centred (its top surface spans about 26% to 75% of the width at
      1440, 9% to 93% at 390), the waterline is visible above the footer, nothing of the island
      is cut by an edge, the sky above the horizon is clear, the moon is not hidden. Read every
      screenshot and fix what looks wrong; return the paths.
- [ ] No hero text after the launch; the header shows logo, "Enter Mpillow", account link, and
      fits at 360 px wide.
- [ ] The layout test, the walk-graph test and the updated experience tests pass; so do
      `pnpm checks components/explore/explore-installed-app.check.ts` and, with the preview
      running, `components/explore/explore-resize.check.ts`.
- [ ] Flowers can still be picked: the pointer changes over a flower and a click opens the
      dialog (the existing tests, plus one screenshot of the float at its new anchor).
- [ ] Lint clean; `eslint-suppressions.json` unchanged.
