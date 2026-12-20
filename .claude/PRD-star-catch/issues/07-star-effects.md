# 07 — Stars, trails and the absorb

**Issue:** not filed
**Type:** AFK
**Status:** built (merged as 3664ff8d). Follow-up in hand: the hole moves off the sheep's face onto the wool and is sized by kind.
**Blocked by:** 06
**Labels:** `enhancement`, `area:explore`

## Goal

The scene can draw falling stars of three kinds with their trails, the ripple of a tap, and a
caught star spiralling into the wool through a black-hole pull, and can turn the sky to night
for a round. A dev-only scripted demo shows all of it without the game.

## What to build

Design: `../design/04-vfx.md`. `../design/prototypes/vfx-starfx.js` is a working
`createStarFx` in plain JS with every shader: port it to TypeScript, do not redesign it.
`../design/prototypes/vfx.html` shows the intended result (`?t=`, `?kind=`, `?rm=1`, `?q=`).

- `components/explore/star-catch-fx.ts`: `createStarFx(deps)` with the interface of `04`
  section 9 (import three as the scene does; no `THREE` in `deps`). Stars and trails
  (analytic trails from position, velocity and acceleration), spawn-in and escape, tap and miss
  ripples, the absorb (hit-stop, spiral, hole, well, shockwave, landing sparks), `beat`, `go`,
  `finish`, motes, the quality tiers and their automatic rule, reduced motion (`04` section 8).
- **Scene wiring** (`explore-scene.ts`): `into(FRONT, fx.front)`, `into(OVER, fx.over)`; the
  nine-line `SKY_FRAG` change and the `uWell` / `uWarp` uniforms; `fx.resize` in `layout()`;
  each frame `fx.setAnchor` from the sheep's wool centre (with `ndcZ` half a world unit behind
  it) then `fx.update`; `fx.glow.kick` moves the camera's y; `onLand(kind)` calls
  `sheep.flare(0.6 | 1.0 | 1.6)` and nothing adds `fx.glow.value` to the wool (PRD). Motes run
  on a night with no round.
- **New on `ExploreScene`:**
  - `fx: Pick<StarFx, "setStars" | "catchAt" | "miss" | "absorb" | "beat" | "go" | "finish">`;
  - `setRound(on: boolean)`: eases the sky to the `NIGHT` stop over 1,400 ms (300 ms reduced
    motion; nothing visible if `stars >= 0.75` already) with the sun and moon at the round
    angles of `01` section 5, rain off, all four wind lines hidden, the sheep's night and the
    fx night following; while on, the scene draws every frame even under reduced motion.
    `setRound(false)` eases back over 1,800 ms to whatever `setSky` last asked for. A `setSky`
    that arrives during a round is remembered, not shown.
- **Dev only**: `/explore?fx=demo` (not in production) runs a scripted 16 s loop like the
  prototype's: `setRound(true)`, three beats and go, stars of all three kinds from a fixed
  list, a miss ripple, one absorb of each kind, a rainbow escape, four overlapping absorbs,
  the end burst, `setRound(false)`. `&t=5.6` freezes it at that second; `&kind=` picks the
  absorb. This is how the slice is seen and checked.

## Acceptance criteria

- [ ] Unit tests on the pure parts (extract them): `spiralAt(g)` starts at the catch point and
      ends at the anchor, and equals the formula of `04` section 4 at five values of `g`; the
      turn direction rule (left of the sheep clockwise, right counter-clockwise); the quality
      rule drops a tier after 45 frames over 22 ms and raises one after 300 frames under 14 ms,
      never above the ceiling; the burst ring buffer overwrites the oldest of 117; a seventh
      absorb lands the oldest at once.
- [ ] A Playwright check against the preview on `/explore?launched=1&fx=demo`: no shader
      compile or link error and no WebGL error in the console over a whole loop; the canvas is
      not blank.
- [ ] Screenshots at 1440x900 and 390x844 at `t` = 0.9, 3.8, 4.95, 5.03, 5.3, 5.6, 5.9, 6.03,
      6.2, 9.2, 10.1, 14.3 for `kind=rainbow`, and the star and gold absorbs: compare each with
      the prototype's (`04`, *Screenshots*; regenerate them from `vfx.html` if the scratchpad
      is gone). The three kinds are told apart at a glance; the spiral passes over the top and
      wraps the sheep; the well is behind the sheep and the grass in front stays in front;
      the sky's own stars visibly bend near the sheep during an absorb. Return the paths; read
      every screenshot and fix what looks wrong.
- [ ] `?hour=13&fx=demo`: the sky reaches night in 1.4 s and returns to day after; without
      `fx=demo` the page at `?hour=13` is unchanged from before this slice (same draw-call
      count by day).
- [ ] Reduced motion emulated: stars move, no trails, no well or hole, still rings only.
- [ ] Draw calls added: 3 in the demo round, 4 while an absorb runs, 1 at night with no
      round, 0 by day (report `renderer.info.render.calls`).
- [ ] Lint clean; `eslint-suppressions.json` unchanged; the existing Explore tests and checks
      and slice 06's tests pass.
