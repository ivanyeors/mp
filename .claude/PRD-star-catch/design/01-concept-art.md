# Star catch: concept art and composition

Concept artist, 2026-12-20. Works inside `00-frame.md`. **cu** = cliff-local units, as in
`02-character-sheep.md` (the space of `PATCH`, `FLOWERS`, `ground(x, z)`; +x right, +z toward
the camera). px are CSS px. Snippets carry comments for the reader; the repository takes none.

**How the numbers were checked.** "Seen" = a screenshot of the real page, with the values tried
through temporary overrides in `explore-scene.ts` (since removed), read by eye. "Calc" = a node
model of the camera in `layout()`, which matched the screenshots to within 5 px.
- Seen at 1440x900, 1280x600, 390x844, 1024x768, 768x1024 and 360x640, day and night: island
  position, scale, waterline, horizon, the new knoll, reeds, lawn counts, moved wind lines, the
  landscape wheel, a placeholder sheep at C. Seen as HTML mock-ups over the real scene at the
  first three sizes: header pill, launch strip, a Start group, a field outline.
- Calc only: 1920x1080, 800x800, 844x390, 390x664; the portrait wheel at `ry 0.44` (seen at
  0.5); the round's moon angles; the walk graph's clearances; everything about the sibling
  specs' sheep, cards and HUD (section 4), which did not exist yet when the shots were taken.

## 1. Composition

One idea: **a small island alone in the sea, its top under the horizon line, so the whole sky is
empty for stars.** The island moves back from 7 to about 12.4 units from the camera (today its
foot runs off the bottom edge and the waterline has never been on screen) and sits deeper in
the water, which shows more lawn and less wall.

### `layout()` changes

Unchanged: the `portrait` switch at aspect < 0.85, `camera.fov` (50 / 38), `horizonNdc`
(-0.3 / -0.2), `CAM_Y`, `CAM_Z`. Replace the `halfWidth`, `scale`, `sunk` and `cliff.position`
lines with:

```ts
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const scale = portrait ? 0.75 * clamp(aspect / 0.462, 0.85, 1.4) : 1.04 * clamp(aspect / 1.6, 0.72, 1.15);
const SUNK = 0.7;                       // cu height of the sea surface, both modes (was 0 / 0.35)
const frontZ = portrait ? 1.67 : 3.3;   // world z of the island's front waterline
cliff.scale.setScalar(scale);
cliff.position.set(-0.33 * scale, -SUNK * scale, frontZ - 1.6 * scale);
shared.uSeaY.value = SUNK;
```

`CLIFF_Z` and `halfWidth` are then unused: delete them. `-0.33` puts x = 0.33 cu, the middle of
the new footprint, on the screen's centre line. `frontZ - 1.6 * scale` pins the front waterline,
so the island cannot slide under the bottom edge at any scale.

| Viewport | scale | `cliff.position` | Horizon | Top surface, x (share of width) | Top surface, y | Waterline | px per cu at C |
|---|---|---|---|---|---|---|---|
| 1440x900 | 1.040 | (-0.343, -0.728, 1.636) | 553, 61.4% | 372 to 1085, 49.5% | 573 to 663, 10.0% of height | 811, 90.1% | 118.7 |
| 1280x600 | 1.196 | (-0.395, -0.837, 1.386) | 368, 61.4% | 377 to 915, 42.0% | 366 to 428, 10.3% | 540, 90.0% | 89.9 |
| 390x844 | 0.750 | (-0.248, -0.525, 0.470) | 557, 66.0% | 36 to 363, 83.8% | 602 to 650, 5.6% | 716, 84.9% | 53.7 |
| 1024x768 | 0.867 | (-0.286, -0.607, 1.913) | 472 | 261 to 776, 50.3% | 515 to 587 | 692, 90.1% | 85.6 |
| 360x640 | 0.913 | (-0.301, -0.639, 0.209) | 423 | 35 to 332, 82.5% | 442 to 482 | 543, 84.8% | 49.0 |

- The grass fringe overhangs the rim: seen 335 to 1130 (55%) at 1440, 20 to 378 at 390.
- Clear sky from the header's bottom edge (68 px) to the horizon: 485 px at 1440x900, 300 px at
  1280x600, 489 px at 390x844. The island's top never rises above the horizon; only the sheep's
  head does, by 11 px, at 1280x600.
- Bottom: sea shows for 89 px under the waterline at 1440x900, 60 px at 1280x600 and 128 px at
  390x844, where the footer and a 34 px home indicator need 68 px. Nothing is cut.

### Waterline (new work: it was never visible)

The wall now meets the sea in view with a hard edge. Add one flat ring per bluff at
y = SUNK + 0.01 cu, following `rim(a) * 1.04`, 0.14 cu wide, `palette.cloud` at alpha 0.5 fading
to 0 outward, its width breathing by 0.04 at 0.25 Hz (still under reduced motion). In
`ROCK_FRAG`, darken the wall by 25% over the first 0.15 cu above `uSeaY`.

### Sun and moon wheel

```ts
if (portrait) { wheel.x = 0;   wheel.r = Math.min(0.34, 0.8 * aspect);  wheel.ry = 0.44; }
else          { wheel.x = 0.5; wheel.r = Math.min(0.68, 0.42 * aspect); wheel.ry = wheel.r; }
// placeBodies: out.set(wheel.x + (Math.cos(a) * wheel.r) / aspect, wheel.y + Math.sin(a) * wheel.ry);
```

`wheel.ry` is a new field: in portrait the arc becomes an ellipse, so the moon climbs higher
than a circle that fits a narrow screen allows. Landscape moves `x` from 0.4 to 0.5 so the
bodies pass to the right of the launch strip.

| Viewport | Arc ends at the horizon, x | Top of the arc | Disc radius |
|---|---|---|---|
| 1440x900 | 778 and 1382 | (1080, 250) | 54 px |
| 1280x600 | 756 and 1164 | (960, 164) | 36 px |
| 390x844 | 52 and 338 | (195, 371) | 34 px |

The island cannot hide the moon while it is up: the land stays under the horizon, where the sea
already covers the disc. Only at the ends of the arc, as a body crosses the horizon, can it sit
behind the knoll (seen at 768x1024, a sunset; keep it). The launch strip ends at about 210 px on
desktop and 250 px on a phone (297 px under a 47 px notch); the disc's highest edge is 196, 128
and 337 px in the three rows, right of the strip in landscape and below it on phones.

### Clouds and wind

- **Clouds: no table change.** They drift, so they frame by height: a band from 28% to 53% of
  the height in landscape and 43% to 59% in portrait (seen), behind the island, leaving the top
  quarter of the sky bare. Round stars are drawn in front of them.
- **Wind lines** are drawn over everything, and two of them would now sweep across the sheep. In
  `WIND_LINES` change line 2 `y: -0.08` to `y: 0.14` and line 4 `y: -0.3` to `y: -0.02` (seen:
  both stay in the sky). Hide all four from the invitation until the round's sky has eased
  back: a wind streak reads as a shooting star.

## 2. The island

**What centring exposes.** Today only x < 1.1 cu is on screen. `RIDGE` runs to x = 7.95 and is
bare right of `SEEN = 2.6`: no blades, fringe, reeds or stones. Centred as it is, the island
would be 10.7 wide and would have to be drawn over 40% smaller to fit a phone. So `RIDGE`
shrinks to a knoll behind and to the right of the lawn. Nothing is mirrored.

| Item | Today | New |
|---|---|---|
| `PATCH` | `bluff(0, 0, outline(2.75, 3.2, 1.5, 2.3, 0.5), ...)` | unchanged |
| `RIDGE` | `bluff(4.2, -1.6, outline(3.75, 3.75, 2.9, 2.9, 2.1), top, 31)` | `bluff(2.2, -1.5, outline(1.5, 1.2, 1.3, 1.5, 2.1), top, 31)`, same `top` function |
| `SEEN` | `2.6`, tested in `lawn`, tufts, `fringe`, leaf clumps | delete the constant and its four tests |
| `lawn(RIDGE, n)` / `fringe(RIDGE, n)` | 520 / 260 | 900 / 500 (about 6,400 blades in all, was 5,770) |
| `lawn(PATCH, 3600)`, `fringe(PATCH, 1100)` | | unchanged |
| `STONES`, `FLOWERS` | | unchanged: the stones now sit behind the stage at the knoll's foot, the flowers front left |

Footprint: x -2.75 to 3.4, z -3.0 to 1.5. The knoll's top is about 0.3 cu above the lawn where
they meet. Reeds (the inline list near line 1254) leave the stage and two are added on the
right. New list, `[x, z, tall]`:

```ts
[0.05, -0.6, 0.78], [0.3, -0.9, 0.6], [-1.05, -1.25, 0.7], [-2.05, -0.6, 0.55], [-1.9, -0.75, 0.72],
[1.25, -0.2, 0.62], [-1.3, -0.95, 0.5], [2.95, 0.05, 0.66], [2.7, -1.0, 0.58],
```

Tufts (the 22 tall clumps) and leaf clumps also skip any spot within 0.6 cu of C. In
`explore-experience.tsx` the float for a flower picked by keyboard or after sign-in still aims
at the old cliff (`innerWidth * 0.72, innerHeight * 0.55`): make it `0.36, 0.63`, or
`0.27, 0.71` when the window is narrower than 0.85 of its height.

### Where the sheep walks

Walkable ground, which is what `02`'s `deps.walkable(x, z)` should return: `onTop(PATCH, x,
z).s <= 0.72` and `onTop(RIDGE, x, z).s >= 1.25`, at least 0.45 cu from every `FLOWERS` entry,
outside every stone's ellipse grown by 0.3, and 0.35 from every reed. Height is `ground(x, z)`.
The sheep never climbs the knoll. **C = (0.45, 0.8)** is the centre of the island for the game
and `02`'s fallback "centre". These eight points pass the rule, as does every listed link
between them; use them as the stroll targets whenever `02`'s random pick finds nothing, and B
and G as the places to stare at the stars.

| | x, z | Feet at 1440x900 | Use | Links to |
|---|---|---|---|---|
| **C** | 0.45, 0.8 | 734, 636 | the game | A, D, E |
| A | 1.45, 0.75 | 852, 632 | graze | C, B, D |
| B | 2.35, 0.4 | 951, 627 | stargaze, far right | A, D |
| D | 1.7, 0.25 | 875, 625 | graze, under the knoll | A, B, C |
| E | -0.35, 0.1 | 644, 635 | graze | C, F, H |
| F | -1.15, 0.2 | 553, 644 | graze, among the flowers | E, G |
| G | -1.5, -0.45 | 525, 634 | stargaze, far left | F, H |
| H | -0.8, -0.75 | 602, 625 | graze, behind | G, E |

Worst clearances on a link (calc): 0.37 from a reed on G to H, 0.57 from a flower on C to E.
The walk reads left and right: the eight points lie within 21 px of each other in y at 1440x900.

**Sheep size.** `02` sized the sheep for today's cliff (145.6 px per cu on desktop, 56.9 on a
phone). Under this layout a cu is smaller on screen (table in section 1), so to keep the size
`02` proved, set `S` to **0.60 in landscape and 0.78 in portrait** (was 0.48 and 0.72): 97 x 67
px at 1440x900, 73 x 51 at 1280x600, 57 x 39 at 390x844, hit radius 43, 32 and 25 px. At C the
sheep faces the viewer and the open sea in front of the island; pose and yaw are `02`'s.

## 3. The overlay

The root's padding, the footer and both dialogs stay as they are. The hero `<div>` (the block
with `mt-[7vh] ... lg:pb-[14vh]`) is removed in both states.

**Header**, all states: `flex items-center justify-between gap-2`, 52 px tall, bottom edge at
`safe-top + 68px`.
- Left: the logo link, unchanged. Right: `flex items-center gap-1 sm:gap-2` holding the **home pill**, then the account link.
  - Home pill after the launch: a `Link` to `links.home`, "Enter Mpillow" and `ArrowRight`
    `size-4`; `inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium
    shadow-[0_10px_30px_-12px_rgba(0,0,0,0.5)]`; dark ink `bg-[#0d1b33] text-white`, light ink
    `bg-white text-[#0d1b33]`.
  - Home pill before the launch: same slot and size, "Home page" with the `House` icon, in the
    outline style of today's "Go to home page" (`border border-white/50 bg-white/10`, or
    `border-[#0d1b33]/40 bg-white/40`; `backdrop-blur-sm`). It replaces that button.
  - Account link: "My account" or "Sign in", unchanged (`min-h-11 px-3 text-sm font-medium`).
  - Under 360 px wide: hide the pill's icon, `px-3`, and "My account" reads "Account". At
    390 px the row is 68 + 150 + 4 + 102 = 324 px of the 350 available.

**After the launch** there is no hero. Keep `<h1 className="sr-only">Mpillow is now live</h1>`
so the page still has a heading. The "Sign up or sign in" button that sits beside "Enter
Mpillow" goes: the header's "Sign in" already opens the same popup (`openPopup`), which after
the launch is the plain sign-in that goes on to the home page. A signed-in visitor sees the
logo, "Enter Mpillow" and "My account". `CONTEXT.md` ("Explore page") and ADR 0030 decision 23
describe the old hero and button and need a dated line.

**Before the launch: the launch strip.** One centred column: `absolute left-1/2
-translate-x-1/2 w-[min(22rem,calc(100vw-2.5rem))] flex flex-col items-center text-center`,
`top-[calc(env(safe-area-inset-top)+4.75rem)]` (under the header) and
`lg:top-[calc(env(safe-area-inset-top)+1.5rem)]` (in the header band, between logo and links).
Ink and text shadows as today. Top to bottom:

| Row | Classes | Gap above |
|---|---|---|
| `<h1>` "Our new home opens in" | `text-[13px] font-medium sm:text-sm` | |
| Timer: four groups in a row, `gap-[clamp(0.5rem,2vw,1rem)]`, `role="timer"` and label as today | value `text-[clamp(1.75rem,min(7vw,5.5vh),2.75rem)] font-semibold leading-none tracking-tight tabular-nums`; unit `mt-1 text-[10px] font-medium uppercase tracking-[0.16em] opacity-80` | 6 px |
| `EXPLORE_LAUNCH_LABEL` | `text-[11px] opacity-85` | 6 px |
| The claim button, same labels and handler as today | `h-10 rounded-button px-5 text-sm font-medium`, colours as today | 12 px |
| Progress, only when `canClaim` | bar `h-1 w-48`; line `mt-1.5 text-xs font-medium tabular-nums` | 8 px |

About 186 px tall at 1440x900 (y 24 to 210), 175 px at 1280x600 and 174 px at 390 (y 76 to
250). Seen as a mock-up at all three, day and night: 150 px or more clear of the island. The
strip fades out (`opacity-0 pointer-events-none`, 300 ms) from the invitation until the game is
put away, and then returns.

## 4. The play field, HUD and controls

`05-gameplay-ux.md` owns what the HUD and cards hold and `03-game-engineering.md` the fit. Both
were written against a guessed composition; this is the room this one gives. The scene exposes
`sheepAnchor()`, the top of the sheep's head when it stands at C (x is 51% of the width).

Zones, top to bottom:
1. **HUD strip**, as `05`: from the safe area's edge down 84 px in portrait, 88 px in landscape.
   While a round plays it stands in place of the header and the launch strip, which fade out
   and come back after. At every other time the header stays, so the way home is never lost.
2. **Field region**: from the strip's bottom to the floor, `floor = sheepAnchor().y - 8`. This
   is the `rect` the scene gives `03`'s `view.ts`: `{ left: 0, top: stripBottom, width: vw,
   height: floor - stripBottom }`. The field fits inside it, one scale, centred.
3. **The sheep and the island**: from the floor to the waterline. No HUD, button or card. Then
   the sea and the footer.

| Viewport | Horizon | Sheep's head | Floor | `wide` 2:1 or `tall` 3:4: left, top, w x h | px per unit |
|---|---|---|---|---|---|
| 1440x900 | 553 | 569 | 561 | wide: 247, 88, 945 x 473 | 0.47 |
| 1280x600 | 368 | 357 | 349 | wide: 379, 88, 522 x 261 | 0.26 |
| 390x844, 47 px notch | 557 | 597 | 589 | tall: 23, 131, 343 x 458 | 0.38 |
| 390x664, Safari with its bars | 439 | 446 | 438 | tall: 62, 84, 265 x 354 | 0.30 |
| 360x640 | 423 | 434 | 426 | tall: 52, 84, 256 x 342 | 0.29 |

"px per unit" takes `wide` as 2000 x 1000 and `tall` as 900 x 1200. Where the siblings must move:
- **Field shapes.** Use `05`'s: `wide` 2:1, `tall` 3:4. `03`'s `FIELDS` (1600 x 900 and
  900 x 1600) do not fit this sky: a 9:16 field is 199 px wide on a 390x664 phone.
- **Which field.** `03` picks `wide` when `rect.width >= rect.height`. On a 390x664 phone the
  region is 390 x 354, so a phone would get `wide`, 390 x 195. Pick by the scene's `portrait`.
- **Less sky than `05` assumed.** Its floors (640 on desktop, 651 on a phone) are 561 and 589
  here, so its fields of 1104 x 552, 390 x 520 and 355 x 473 (375x667) are really 945 x 473,
  343 x 458 and 255 x 340. A star's 44 px hit radius, at 11.3% of the `tall` field's width, is
  39 px and 29 px. The island cannot go lower: the waterline is already at 85% and 90%.
- **Too short to play.** If the field is under 220 px tall (136 px on a phone held sideways,
  844x390), the invitation says "Turn your phone upright to play" in place of Start.

**The invitation and How to play** (`05`: a 288 px popover above `sheepAnchor()`, offset 12).
Its bottom edge is at 557, 345 and 585 px in the first three rows; above it there
is 481, 269 and 462 px to the header. A 300 px How to play card does not fit at 1280x600: lock
the popover to `side="top"` with `avoidCollisions={false}` and give it `max-height:
var(--radix-popover-content-available-height)` with its own scroll, so it never flips down over
the sheep. Seen with a mock-up: a 96 px Start group above the sheep clears it at all three
sizes. The result dialog may cover the island: the round is over.

## 5. Mood and palette

**The round's sky is the existing `NIGHT` stop** in `lib/explore/sky.ts`, `skyPalette(-18,
false)`, never the overcast version: rain cuts `stars` to 0.08, so the round passes `raining:
false` and the rain lines fade with it.

| top | mid | horizon | glow | cloud | cloudShade | seaDeep | seaShallow | tint | stars |
|---|---|---|---|---|---|---|---|---|---|
| `#0a0f2c` | `#151d4a` | `#2c3470` | `#39407e` | `#39437f` | `#1f2756` | `#080d2a` | `#1c2760` | `#5d6aa8` | 1 |

- Ease in over 1400 ms on Start and out over 1800 ms once the result shows, ease-in-out, every
  colour mixed in RGB as `mix()` does, `stars` to 1 and `sunStrength` to 0 as `04-vfx.md` says;
  `ink` is "light" from the first frame. Reduced motion: 300 ms. If `stars` is already 0.75 or
  more, almost nothing changes.
- The bodies go with it, as a time-lapse: for the round give `setSky` a `sun.wheel` of 270 and
  a `moon.wheel` of 55 (landscape) or 20 (portrait); the scene already eases bodies along the
  arc. The moon then rests at (1253, 305) at 1440x900 and (1077, 201) at 1280x600, outside the
  field's right edge, and at (330, 494) on a phone, in the field's bottom right corner.
  Afterwards both return to their real angles.

Eight colours, with their contrast against `mid` `#151d4a`, the middle of the field:

| | Hex | Use | Contrast |
|---|---|---|---|
| 1 | `#fff4cf` | common star: core; halo the same at 35% alpha, 2.4 times the core's radius | 14.6 |
| 2 | `#ffc83d` | gold star: core and halo (45%); its glints use colour 1 | 10.4 |
| 3 | `#ff5fa2` | rainbow trail, stop 1, at the head | 5.7 |
| 4 | `#ffd166` | rainbow trail, stop 2 | 11.1 |
| 5 | `#5eead4` | rainbow trail, stop 3 | 10.9 |
| 6 | `#a78bfa` | rainbow trail, stop 4, fading to alpha 0 at the tail | 5.9 |
| 7 | `#3fe0d0` | wool glow: the rim light and the pulse when a star is absorbed | 9.8 |
| 8 | `#2a7bff` | wool deep: the layer inside the wool, shading toward `#151d4a` | 4.1 |

- The scene's own stars are `#fff7e6` points of 1 to 2 px, so game stars must differ by size and
  halo, not hue. Tell the kinds apart by shape as well as colour: common is a round four-point
  star, gold is larger with a ring, rainbow is a comet with a trail.
- By day the sheep stands against the sea (`#1b78c2`), where colour 7 has a contrast of only
  2.8. Outside a round the outer fleece wants to be at least as light as `#a9f1ea` (colour 7
  mixed 55% to white, contrast 3.6), with colours 7 and 8 kept for the inside.

## 6. Sketches

Desktop, 1440x900 at one third size. Dashed: only before the launch, or only in the game.

<svg viewBox="0 0 480 300" width="480" xmlns="http://www.w3.org/2000/svg" font-family="sans-serif" font-size="7">
  <rect width="480" height="184" fill="#151d4a"/><rect y="184" width="480" height="116" fill="#080d2a"/>
  <line x1="0" y1="184" x2="480" y2="184" stroke="#5d6aa8"/><text x="4" y="181" fill="#9aa6d8">horizon 61.4%</text>
  <rect width="480" height="29" fill="#ffffff" opacity="0.06"/>
  <text x="64" y="12" fill="#9aa6d8">header, 68 px;</text><text x="64" y="21" fill="#9aa6d8">HUD strip in a round, 88 px</text>
  <rect x="33" y="5" width="24" height="18" rx="9" fill="#fff"/><text x="36" y="16" fill="#0d1b33">logo</text>
  <rect x="366" y="7" width="56" height="13" rx="6.5" fill="#fff"/><text x="372" y="16" fill="#0d1b33">Enter Mpillow</text>
  <text x="428" y="16" fill="#fff">Sign in</text>
  <rect x="181" y="8" width="118" height="62" fill="none" stroke="#ffd166" stroke-dasharray="3 2"/>
  <text x="186" y="34" fill="#ffd166">launch strip (before launch):</text>
  <text x="186" y="44" fill="#ffd166">countdown, date, claim button</text>
  <rect x="82" y="29" width="315" height="158" fill="none" stroke="#5eead4" stroke-dasharray="4 3"/>
  <text x="87" y="88" fill="#5eead4">play field "wide" 2:1</text><text x="87" y="98" fill="#5eead4">945 x 473 px, stars fall here</text>
  <path d="M259 184 A101 101 0 0 1 461 184" fill="none" stroke="#fff4cf" stroke-opacity="0.35" stroke-dasharray="2 3"/>
  <circle cx="360" cy="83" r="18" fill="#fff4cf"/><text x="382" y="80" fill="#fff4cf">moon, top of its arc</text>
  <circle cx="418" cy="102" r="9" fill="none" stroke="#fff4cf"/><text x="398" y="121" fill="#fff4cf">moon in a round</text>
  <rect x="197" y="126" width="96" height="60" rx="6" fill="none" stroke="#fff" stroke-dasharray="3 2"/>
  <text x="203" y="140" fill="#fff">invitation card:</text><text x="203" y="150" fill="#fff">Start, How to play</text>
  <path d="M112 208 L124 191 L290 191 L300 186 L352 186 L362 191 L376 221 L360 270 L122 270 Z" fill="#5a4a6a"/>
  <path d="M112 208 L124 191 L290 191 L300 186 L352 186 L362 191 L376 221 L250 226 Z" fill="#86b455"/>
  <text x="306" y="198" fill="#0d1b33">knoll</text><text x="128" y="262" fill="#fff">island: 49.5% of the width, waterline 90%</text>
  <circle cx="145" cy="197" r="3" fill="#ff9cc2"/><circle cx="163" cy="196" r="3" fill="#b9a6ff"/><circle cx="205" cy="195" r="3" fill="#fff6f0"/>
  <text x="128" y="216" fill="#0d1b33">flowers</text><rect x="262" y="188" width="12" height="8" fill="#b58a63"/>
  <ellipse cx="245" cy="201" rx="16" ry="11" fill="#3fe0d0"/><text x="226" y="222" fill="#0d1b33">sheep at C</text>
  <path d="M175 210 L184 209 L215 210 L245 211 L284 210 L292 207 L317 208" fill="none" stroke="#fff" stroke-dasharray="1 2"/>
  <text x="33" y="292" fill="#9aa6d8">footer: copyright, How points work, Privacy</text>
</svg>

Phone, 390x844 with a 47 px notch, at half size.

<svg viewBox="0 0 195 422" width="195" xmlns="http://www.w3.org/2000/svg" font-family="sans-serif" font-size="6.5">
  <rect width="195" height="278" fill="#151d4a"/><rect y="278" width="195" height="144" fill="#080d2a"/>
  <line x1="0" y1="278" x2="195" y2="278" stroke="#5d6aa8"/><text x="3" y="275" fill="#9aa6d8">horizon 66%</text>
  <rect y="23.5" width="195" height="42" fill="#ffffff" opacity="0.06"/><text x="3" y="18" fill="#9aa6d8">safe area; header; HUD strip to 131 px in a round</text>
  <rect x="10" y="31.5" width="34" height="22" rx="11" fill="#fff"/><text x="17" y="45" fill="#0d1b33">logo</text>
  <rect x="83" y="33" width="70" height="20" rx="10" fill="#fff"/><text x="92" y="45.5" fill="#0d1b33">Enter Mpillow</text>
  <text x="158" y="45.5" fill="#fff">Sign in</text>
  <rect x="11.5" y="65.5" width="171.5" height="229" fill="none" stroke="#5eead4" stroke-dasharray="4 3"/>
  <rect x="20" y="61.5" width="155" height="87" fill="none" stroke="#ffd166" stroke-dasharray="3 2"/>
  <text x="25" y="96" fill="#ffd166">launch strip (before launch):</text>
  <text x="25" y="106" fill="#ffd166">countdown, date, claim button</text>
  <text x="16" y="160" fill="#5eead4">play field "tall" 3:4</text><text x="16" y="169" fill="#5eead4">343 x 458 px</text>
  <path d="M26 278 A72 93 0 0 1 169 278" fill="none" stroke="#fff4cf" stroke-opacity="0.35" stroke-dasharray="2 3"/>
  <circle cx="97.5" cy="185.5" r="17" fill="#fff4cf"/><text x="120" y="183" fill="#fff4cf">moon, top of arc</text>
  <circle cx="165" cy="247" r="8" fill="none" stroke="#fff4cf"/><text x="124" y="236" fill="#fff4cf">moon in a round</text>
  <rect x="28.5" y="212" width="144" height="80" rx="6" fill="none" stroke="#fff" stroke-dasharray="3 2"/>
  <text x="36" y="226" fill="#fff">invitation card: Start, How to play</text>
  <path d="M10 318 L18 301 L140 301 L147 298 L176 298 L181 301 L189 325 L179 358 L14 358 Z" fill="#5a4a6a"/>
  <path d="M10 318 L18 301 L140 301 L147 298 L176 298 L181 301 L189 325 L100 330 Z" fill="#86b455"/>
  <circle cx="33" cy="307" r="3" fill="#ff9cc2"/><circle cx="46" cy="306" r="3" fill="#b9a6ff"/><circle cx="72" cy="306" r="3" fill="#fff6f0"/>
  <ellipse cx="100.5" cy="308.5" rx="14" ry="10" fill="#3fe0d0"/><text x="120" y="318" fill="#0d1b33">sheep at C</text>
  <text x="18" y="350" fill="#fff">island: 84% of the width, waterline 85%</text>
  <rect x="12" y="318" width="171" height="58" fill="none" stroke="#ff5fa2" stroke-dasharray="2 2"/>
  <text x="16" y="385" fill="#ff5fa2">cookie notice sits here until "Got it"</text>
  <text x="10" y="410" fill="#9aa6d8">footer, above the safe area</text>
</svg>

## Things the build should know

- **Launch date in code.** `lib/explore/launch.ts` has `EXPLORE_LAUNCH_AT =
  "2026-12-15T23:59:00+08:00"` and the label "15 December 2026", not 31 December as the brief
  and `CONTEXT.md` say. On this branch the page is therefore already in its after-launch state,
  and the launch strip could only be checked as a mock-up.
  Open question: is 31 December the launch, and should the constant and label change first?
- **Cookie notice on phones.** The consent bar is fixed to the bottom and at 390x844 covers
  y 635 to 752: the whole island and the sheep, until "Got it" is pressed. On desktop it sits
  bottom right, over the sea and the foot of the island's right corner.
  Open question: should it sit at the top of the screen on `/explore` on phones, so a first-time
  visitor can see the sheep at all? Recommended: yes, on this page only.
- **The home page's Explore still** (and the new "Step into Explore" card) shows the old
  composition and wants a fresh capture once this ships.
