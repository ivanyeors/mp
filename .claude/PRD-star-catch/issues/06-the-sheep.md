# 06 — The sheep

**Issue:** not filed
**Type:** AFK
**Status:** built (merged 2026-12-20)
**Blocked by:** 02
**Labels:** `enhancement`, `area:explore`

## Goal

A small sheep with glowing cosmic wool lives on the island: it grazes, strolls between spots
and looks up at the sky. Tapping it makes it hop and trot to the island's centre. Nothing on
the page says it can be tapped.

## What to build

Design: `../design/02-character-sheep.md` (the reference implementation is `createSheep` in
`../design/prototypes/sheep.html`; port it, do not redesign it), with the PRD's *Reconciled
decisions*: centre and waypoints from slice 02 (`ISLAND_CENTRE`, `WAYPOINTS`, `walkable`), sizes
0.60 landscape and 0.78 portrait.

- `components/explore/star-catch-sheep.ts`: `createSheep(deps)` with the interface of `02`
  section 8. Geometry, rig, pose channels, gaits, states, the wool, skin, halo and pool shaders
  as specified; the wool GLSL in `02` section 2 is verbatim.
  - **Walking** uses the waypoint graph in place of random candidates: from a waypoint it picks
    a linked one (never straight back unless it is the only link), walks the straight link,
    then does what the waypoint is for (graze; at B and G, stargaze, and at night only for
    "stars"). `deps.waypoints` carries the graph. The timings of the idle loop in `02` section 4
    stay.
  - `random` defaults to `Math.random`: this is looks, not the simulation.
- **Scene wiring** (`explore-scene.ts`), small and in one place each: create the sheep after
  the island is built, `cliff.add(sheep.root)`; `sheep.setSize` in `layout()`;
  `sheep.setNight(palette.stars)` where the palette is applied; `sheep.update(dt, t)` in
  `frame()` with its result keeping the loop drawing; the hit sphere in the pointer raycast
  with the flowers (nearest hit wins), pointer cursor over it, `setHover` and `lookAt` on fine
  pointers; `dispose`.
- **New on `ExploreScene` / options:**
  - option `onSheep(at: { x: number; y: number }): void`, called on a click or tap on the
    sheep;
  - `sheep: Pick<Sheep, "setState" | "walkTo" | "lookAt" | "flare" | "setCharge" | "state">`
    for the game;
  - `sheepAnchor(): { x: number; y: number; woolR: number }`: the top of the head and the
    wool's on-screen radius, CSS px, now;
  - `fieldFloor(): number`: the y of the top of the sheep's head when it stands at C, minus 8;
  - `setFlowersPickable(on: boolean)`.
- **Overlay** (`explore-experience.tsx`, no new effect): pass `onSheep`. Until the game exists
  (slice 09), a tap plays `noticed`, the sheep trots to C, faces the viewer for 4 s, then
  wanders again. Add the visually hidden button "Say hello to the sheep" directly after "Pick a
  flower" with the same classes (`05` section 6); activating it does the same as a tap.
- **Reduced motion** as `02` section 7.
- **Dev only** (`NODE_ENV !== "production"`, read in the page like `hour` and `rain`):
  `?sheep=<state>` holds the sheep in that state at C for screenshots.

## Acceptance criteria

- [ ] Unit tests on the pure parts (extract them): pose functions return REST at `tau = 0`
      where the spec says so and are finite for every state over 0 to 10 s; the gait advances
      phase by distance (no foot slide: phase per unit distance is constant); the next-waypoint
      choice only returns linked, walkable waypoints over 10,000 draws; `flare` takes the larger
      of the remaining glow and the new strength.
- [ ] `preview shoot` of `/explore?launched=1` at 1440x900 and 390x844, at `?hour=22` and by
      day, plus `?sheep=graze`, `stargaze`, `noticed`, `aim`, `cheer`, `sulk`: the sheep reads as
      a cute sheep with glowing blue and turquoise wool, stands on the lawn (not floating, not
      sunk past the belly), is about 67 px tall at 1440x900 and 39 px at 390x844 (measure it),
      and does not overlap a flower at C. Return the paths; read every screenshot.
- [ ] Two screenshots 0.8 s apart while it strolls show the star field shifted inside the wool
      (the parallax), as `parallax-walk-pair.png` did in the prototype.
- [ ] A Playwright check against the preview: clicking the sheep's on-screen position calls
      `onSheep` (observe the hop: the sheep's screen position changes and it ends at C within
      6 s); clicking a flower still opens the flower dialog; the hidden button is reachable by
      Tab and does the same.
- [ ] Draw calls for the sheep are 11 (log `renderer.info.render.calls` with and without it in
      the dev build and report both numbers).
- [ ] With reduced motion emulated, a tap places the sheep at C at once and nothing animates.
- [ ] Lint clean; `eslint-suppressions.json` unchanged; the existing Explore tests and checks
      pass.
