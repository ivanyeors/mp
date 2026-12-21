# PRD — Star catch: a hidden game on the Explore page, and the island moved to the centre

**Status:** built and merged to `main` on 2026-12-21 (pull request 687), staged and not yet promoted; the migration was applied to production the same day, with ledger version `20261221100000`. No round has been played on a real phone yet. Slices in [`issues/`](issues/README.md).
**Issue:** not filed.
**Owner request (2026-12-20):** "I want to create a simple game … as subtle as possible as if
it's discovered by accident." A sheep with glowing blue and turquoise cosmic wool strolls the
island; tapping it starts a round of catching falling stars (easy ones, rare gold ones, very
hard rainbow shooting stars); caught stars are pulled into the wool with a black-hole effect;
a leaderboard named from the account, with sign-up for guests; "no one can hack/cheat the
system". Also: move the cliff to the centre, remove the hero text ("The wait is over / Mpillow is
now live. / Our new home is open. Come on in. / Enter Mpillow"), and add a "Step into Explore"
card to the account home.
**Design:** [`design/`](design/). `00-frame.md` (the fixed decisions), `01-concept-art.md`
(composition, island, overlay, palette), `02-character-sheep.md` and
`prototypes/sheep.html`, `03-game-engineering.md` (simulation, protocol, data, threats),
`04-vfx.md` with `prototypes/vfx.html` and `prototypes/vfx-starfx.js`, `05-gameplay-ux.md`
(flow, layouts, scoring, copy). Serve the repo root (`python3 -m http.server`) to open the
prototypes. **Where this PRD and a spec differ, this PRD wins**; the differences are listed
under *Reconciled decisions*.
**Decision record:** ADR 0071 (Star catch: server-replayed scoring, stardust is not Points).
**Builds on:** ADR 0030 decision 23 (the Explore page), the Explore scene
(`components/explore/explore-scene.ts`).

## Problem statement

1. **The Explore page has nothing to find.** It is a pretty scene with a headline over it.
   Nothing rewards looking closely, and nothing brings a visitor back.
2. **The scene is off to one side.** The cliff hangs off the right edge and the hero text holds
   the middle. After the launch (15 December 2026, `lib/explore/launch.ts`) that text only says
   the site is live.
3. **A leaderboard is worthless if it can be forged.** Any score the browser reports can be
   edited. A public list of names needs scores the server worked out itself.
4. **Signed-in Customers have no way back to Explore** from their account.

## Owner decisions

From the request. Items marked *design default* were chosen in this PRD and are for the owner
to confirm in review; each is cheap to change.

1. **Hidden.** No button, label, banner or copy anywhere says there is a game. The only way in
   is to tap the sheep (or, for keyboard and screen-reader users, a visually hidden button). The
   account-home card says nothing of it.
2. **The sheep.** Cute, with glowing blue and turquoise cosmic wool whose star field shifts
   inside it as it moves (parallax). It strolls the island, grazes, and now and then looks up
   at the sky.
3. **Tap the sheep:** it walks to the island's centre; a small card offers Start and How to
   play. (2026-12-21: How to play is gone, Star catch 2 PRD decision 5.)
4. **The round:** taps or clicks catch falling stars. Ordinary stars are easy, gold stars are
   rare, rainbow shooting stars are very hard.
5. **Caught stars are absorbed** into the wool along a spiral, with a black-hole pull and a
   glow as each one lands.
6. **A leaderboard**, named from the account. A guest is offered sign-up after a round and
   comes back to see that round on the board.
7. **Scores cannot be forged.** The server decides every score (see *Solution*, *Proof*).
8. **Layout:** the island moves to the centre; the hero text goes; a "Step into Explore" card
   is added to the account home.
9. *Design default.* **The score is "stardust", never "points".** **Points** are the loyalty
   balance worth S$0.01 each (ADR 0030). Stardust has no money value, is never exchanged for
   anything, and nothing in Star catch touches `points_ledger` or any money path. This also
   caps what cheating can win: a name on a list.
10. *Design default.* **The board shows first name and last initial** ("Ivan Y."), read from
    the Customer when the board is read. A Customer with no first name is asked for one after
    their first round and is not listed until they give it. Every listed player can hide
    themselves with one link. Staff can keep a Customer off the board (`star_catch_blocks`).
11. *Design default.* **"Enter Mpillow" moves to the header** as a small pill; the logo already
    links home. The pre-launch countdown and claim button are kept as a compact strip under the
    header (the launch has passed, so this state is no longer shown, but its code and tests stay).
12. *Design default.* **No keyboard play in version 1.** Keyboard and screen-reader users reach
    the card, How to play and the leaderboard. A key that aims would beat every pointer player.
    (2026-12-21: How to play is gone; they reach the card and the leaderboard.)

## Reconciled decisions

The five specs were written in parallel. Where they disagree:

| Topic | Decision | Over |
|---|---|---|
| Field shapes | `wide` 2:1 = 1600 x 800 units, `tall` 3:4 = 900 x 1200 units (`01` section 4, `05`). `tall` when the scene is `portrait` (aspect < 0.85), fixed for the run. | `03` (16:9 and 9:16, chosen by the rectangle) |
| Field rectangle on screen | The region from the HUD strip's bottom (`safeTop + 84` in portrait, `safeTop + 88` in landscape) down to the floor (`sheepAnchor().y - 8` with the sheep at C), full width; the field is fitted inside it at one scale, centred (`01` section 4). Under 220 px tall no round is offered: "Turn your phone upright to play". | `05` section 2 pixel figures |
| Scoring rules and numbers | `05` section 3, in the structure and determinism rules of `03` section 1. Fixed counts: 5 gold, 4 rainbow. Radii in field units: star 64 wide / 102 tall, gold 50 / 83, rainbow 44 / 69 (38, 30 and 26 px at 1440x900; 39, 32 and 26 px on a 390 px phone). | `03` `RULES` baseline (combo every 5, 250 for a rainbow, fever) |
| Taps | `minTapGapMs` 20 (two thumbs may land together), hit tests forgive three frames of display lag (`hitLagsMs` `[0, 16, 32, 48]`), no margin outside the field. A gold star's own stardust uses the multiplier before its jump. | `03` as revised (`hitLagsMs` `[0]`) |
| `03` was revised after this table was first written | It now encodes the rules of `05`. Where it still differs, this PRD and the issues win: `DEADLINE_MS` 128000 (it says 189000), guest rounds 30 days (7), countdown 1,500 ms (1,000), wide radii 64 / 50 / 44 (58 / 46 / 41), the hidden table. | `03` |
| Rainbow path | A shallow quadratic Bézier wholly inside the field, start to end 1.0 to 1.2 times the field's shorter side, life 1,100 ms, `cueMs` 400 (the start point twinkles 400 ms before it spawns; drawing only). | `03` step 4 (edge to edge) |
| Countdown | 1,500 ms from the `start` reply to t0: `fx.beat()` at 0, 500 and 1,000 ms with "Ready", then `fx.go()` and "Catch the stars". | `05` (1,000 ms), `03` (up to 3,000) |
| Finish deadline | `DEADLINE_MS = 128000` (60 s round, 8 s start, 60 s grace). The store retries a failed save by itself for 55 s; after that "Try again" is offered until the server answers `expired`. | `05` (2 minutes) |
| Guest rounds | Kept 30 days (cookie and rows). Copy: "This round is kept on this browser for 30 days." | `05` (7 days) |
| No first name | Not listed, and asked for a name (`05`, `name` step). `star_catch_display_name` never invents "Stargazer"; the board skips Customers whose first name is empty. | `03` ("Stargazer") |
| Invitation and How to play | One `Popover` anchored above the sheep (`05`). | `01` (a column at the horizon) |
| Result, leaderboard, sign-in, name, errors | One `Dialog` with stages; the phone drawer may cover the island (`05`). | `01` ("no card below the horizon") |
| During a round | The header, footer and any launch strip fade out and are `inert`; the HUD takes the top band (`05`). | `01` ("header links stay live") |
| HUD content | `05` section 2 (stardust, time, combo chip, rainbow pips, rush bar, Leave). | `01` (three chips) |
| Visit-data notice bar | Left exactly as it is, in every phase. On a phone it covers the sheep until dismissed, so it is gone before any round starts. | `05` (hide in a round); `01` asks to move it: an owner question |
| Sky for a round | Ease to the `NIGHT` stop over 1,400 ms (300 ms reduced motion; nothing if already night), moon and sun to the round angles of `01` section 5, rain off, wind lines hidden. Held through the result and leaderboard; eases back over 1,800 ms when the game closes. | `04` (1,600 / 2,400 ms), `05` (1,200 ms) |
| Island centre and walking | Centre C = (0.45, 0.8) and the waypoint graph of `01` section 2. The sheep walks waypoint to linked waypoint; it stares at the sky at B and G. | `02` (random candidates, centre (-0.9, -0.2)) |
| Sheep size | `sheep.setSize(portrait ? 0.78 : 0.60)` (`01` section 2: 97 x 67 px at 1440x900, 57 x 39 px at 390x844), then checked in the real scene. Tap target at least 48 px across. | `02` section 0 (0.48 / 0.72 on the old layout) |
| Wool glow on a catch | `fx.onLand(kind)` calls `sheep.flare(0.6 / 1.0 / 1.6)`. `fx.glow.value` is not also added. `fx.glow.kick` moves the camera. The absorb hole stays in the fx module. | `04` (glow added to `uGlow`), `02` (0.5 / 0.8 / 1.0) |
| Daylight wool | As `02` (pale lit fleece showing the cosmos face-on). | `01` section 5 (fleece `#a9f1ea`, dark face) |

## What exists

- `/explore`: a server page (`app/[lang]/explore/page.tsx`) and a client overlay
  (`components/explore/explore-experience.tsx`) over one procedural three.js scene
  (`explore-scene.ts`, no assets, four passes: BACK, BODIES, FRONT, OVER). The sky follows the
  visitor's local time. Flowers can be picked (`pick_explore_flower`), with a sign-up dialog
  that returns through `?flower=`.
- `lib/rate-limit.ts` (shared counters with a per-instance fallback), `LoginForm
  audience="customer" nextPath=…` for sign-up, `supabaseAdmin()` for server-only reads and
  writes, `scripts/check-*-sql.sh` for SQL tests on a throwaway Postgres.
- The landing page's "Step into Explore" card (`components/sections/landing/explore-section.tsx`).

## Solution

### The page (slices 02, 03)

The island sits in the middle of the screen, pushed back so its waterline shows and the whole
sky above the horizon is empty (`01` sections 1 and 2). The hero block is removed in both
states. After the launch the header holds the logo, an "Enter Mpillow" pill and the account
link; the page keeps a visually hidden `<h1>`. The account home gets a small card linking to
Explore (built: slice 03).

### The sheep (slice 06)

`components/explore/star-catch-sheep.ts`, as `02`: 11 draw calls, no textures. Wool: 36 merged
lumps with an unlit shader sampling three star layers and a nebula in view-plane coordinates
anchored to the sheep, each layer lagging by a different amount, so the star field slides inside
the wool as it walks. It wanders the waypoint graph, grazes most of the time, and looks up
about once every 35 s (at the stars only when they are out). Hover on a fine pointer: pointer
cursor, ears perk. Nothing else marks it.

### The round (slices 04, 07, 08, 09)

Tap the sheep: it hops, trots to C and a 288 px card opens above it: Start, How to play,
Leaderboard. Start asks the server for a round; the sky eases to night; after a 1,500 ms
countdown, 60 seconds of stars fall inside the field. A tap catches at most one star. Scoring
(sim version 1, all integers; the full table is `05` section 3):

| | Ordinary star | Gold star | Rainbow shooting star |
|---|---|---|---|
| A round has | 75 to 79 | 5, one in each 10 s from 6 s | 4, in fixed windows, the last inside the final 10 s |
| On screen for | 2.8 s falling to 2.2 s | 1.7 s | 1.1 s |
| Stardust | 10 | 50, and the combo jumps to its next step | 150, then every catch counts double for 6 s |

- **Easy to be pleased.** Catches in a row build a combo: x2 at 5, x3 at 12, x4 at 21, x5 at 32.
  A star that falls past never breaks it. A tap on empty sky drops one step, not everything
  (and the next 250 ms of taps are ignored, so mashing earns nothing). A steady-aim bonus of up
  to 800 rewards accuracy.
- **Hard to forgive yourself.** A rainbow is worth 150 times the multiplier, then six seconds of
  double stardust, and all four give +1,000. A tap that just misses one costs nothing and shows
  "So close". One that escapes drains to grey, its HUD pip goes hollow for the rest of the
  round, and the result states what got away: "2 rainbow stars got away, and about 1,240
  stardust with them." More than half the top of the board is rainbows.
- **Come back.** Personal best on the card and in the HUD, the next name to pass on the result
  ("160 more stardust passes Mei T."), and a board that starts again every Monday 00:00
  Singapore time, beside an all-time board.

Caught stars travel a spiral around the wool and dive in (`04` section 4): a hole opens in the
wool, a spiral well turns behind the sheep, the night-sky stars near it bend inward, and on
landing the wool flares and a shockwave ring goes out. Gold and rainbow are larger and longer.
Reduced motion keeps the falling stars and replaces everything else with short fades.

### Proof: how a score cannot be forged (slices 04, 05, 11)

The browser never sends a score. The only thing it sends is where and when it tapped.

1. **The server draws the round.** `startStarCatch` inserts a run row: owner (Customer, or
   the SHA-256 of an httpOnly guest cookie), a seed drawn by the database, the field, the sim
   version, the start time on the database clock, a deadline. The reply carries the run id and
   seed.
2. **One simulation, two callers.** `lib/star-catch/` is a pure integer simulation: a seeded
   32-bit PRNG, star paths that are lines and quadratic Béziers evaluated with exact integer
   arithmetic (`Math.floor` of an exact quotient), hit tests on squared distances. No floats,
   trigonometry, clocks or randomness, enforced by `determinism.check.ts`, which parses the
   source. The same inputs give the same result on every engine, bit for bit.
3. **The verdict is a replay.** `finishStarCatch` receives the run id and the tap list
   (`[ms, x, y, …]` integers in field units), re-runs the simulation from the stored seed and
   writes the result in one `UPDATE … WHERE status = 'open'`: exactly once, however many
   requests race. Taps dated later than the database clock allows, out of order, too close
   together, too many, or outside the field are refused.
4. **Every score can be re-derived.** The row keeps the taps and their SHA-256. From (sim
   version, seed, taps) anyone with the code can recompute the score; `pnpm star-catch:audit`
   does that for every stored run and reports any that do not match.
5. **No other way in.** Tables have RLS on and no policy; nothing is granted to `anon` or
   `authenticated`; every function is `service_role` only. No action accepts a score or a name.

What this stops: made-up scores, replaying a good run, finishing twice, finishing someone
else's run, editing the client's rules, renaming yourself. What it bounds: slow-motion play
(the deadline), fishing for a lucky seed and flooding (rate limits, three open rounds per
owner), many accounts (each needs a confirmed email and a real 60 s).

**What it cannot stop, said plainly:** a program that reads the seed in a real browser and
plays the round perfectly in real time. No design that lets the browser draw the stars can.
It is bounded by 60 real seconds per run, the start limits, plausibility flags that quietly
keep inhuman runs off the board (dead-centre taps, instant reactions, metronome timing), the
Staff block list, and above all by stardust buying nothing.

### Leaderboard and accounts (slice 10)

The board is a query (best eligible run per Customer, this week or all time), not a table that
can drift. Top 20, the viewer's own row pinned with their real rank. A guest finishes a round,
sees where it would stand, and signs in with the house form; they return to `/explore?stars=1`,
the server moves their finished rounds to their Customer once (the guest key is cleared in the
same statement) and the board opens. A Customer with no first name is asked for one (it is
saved to their account only if empty). "Hide me from the leaderboard" stores one flag.

## Copy rules

- The score is **stardust**. Never "points", "score" in customer copy, "coins" or "rewards".
- The game is **Star catch**; the stars are **star**, **gold star**, **rainbow shooting star**
  (short: rainbow star). The list is the **leaderboard**.
- Nothing outside the game's own card and dialogs mentions it.
- A refused run is never an accusation: "That round could not be counted."
- Sentence case, no em dashes. Full copy table: `05` section 5, with the 30-day change above.

## User stories

1. As a visitor, I notice a small glowing sheep on the island, tap it out of curiosity, and am
   offered a 60-second round.
2. As a player, I catch ordinary stars easily, watch my combo climb, and feel the wool swallow
   each star.
3. As a player, I see a rainbow shooting star streak past, miss it, and am told exactly what it
   cost me, so I press Play again.
4. As a guest, I finish a round, see I would be 14th this week, sign in, and find my round on
   the leaderboard under my name.
5. As a Customer, I see my best, my place this week, and the name just above me.
6. As a Customer who does not want to be listed, I hide myself with one link.
7. As the owner, I can trust that every name on the board earned its stardust in a real
   60-second round, re-check any of them, and block anyone.
8. As a keyboard or screen-reader user, I can reach the card, read How to play and read the
   leaderboard.
9. As a Customer on my account home, I can open Explore from a small card.

## Non-goals

- Stardust worth anything: no Points, vouchers, prizes or draws. (A prize would change the
  threat model; it needs a new ADR.)
- Keyboard play, sound, haptics, pause, multiplayer, daily challenges, streaks, notifications.
- An Admin Panel screen. Blocking is one `insert` in the SQL editor; the switch is the
  `star_catch_enabled` site setting.
- Translating the game's copy (the Explore overlay is English today).
- Moving the visit-data notice bar, or a new still for the landing card (owner questions).

## Risks

| Risk | Mitigation |
|---|---|
| A perfect bot tops the board | Bounded, not stopped (above). Flags, blocks, weekly reset, no prize. Named in the ADR. |
| A phone GPU cannot hold the frame rate | The fx module drops quality tiers by itself (`04` section 7); the wool is at most a 100 x 80 px shader; `PIXEL_BUDGET` already caps the canvas. Not measured on a real phone: an owner check before promoting. |
| What the player sees differs from what is scored | Stars are drawn in screen space at exactly `fieldToView(starPosF())`; hit tests forgive three frames of display lag; the result shown is always the server's. |
| A public name the Customer did not expect | "Shown as Ivan Y." on the result before anything else; one-link hide; first name and initial only; never an email. |
| A typed name is rude | Letters, spaces, hyphens and apostrophes, 30 at most; Staff can rename or block. Owner question: hold typed names for review? |
| The database or migration is missing | The page adds no read; every action returns `unavailable`; the sheep still strolls. |
| The hero removal contradicts ADR 0030 decision 23 | ADR 0071 and a dated line in `CONTEXT.md` (slice 01). |

## Success criteria

- Every acceptance criterion in `issues/` has a passing check, and `pnpm lint`, `pnpm test`
  and `pnpm checks` pass on the integration branch.
- A scripted player in a real browser against the preview finishes a round and the server's
  total equals the page's; a forged, replayed, early or oversized finish is refused (slice 11).
- Screenshots at 1440x900 and 390x844 of: the page at rest, the card, a round with all three
  star kinds, an absorb, the result, the leaderboard.
- The owner applies the migration and plays one round on a real phone before promoting.
