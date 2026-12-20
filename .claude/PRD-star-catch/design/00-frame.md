# Star catch: the frame every design spec works inside

Written by the orchestrator on 2026-12-20 from the owner's request. These are fixed. A spec may
argue with one in an "Open question" line, but must still design inside it.

## What the owner asked for

A hidden game on the Explore page (`/explore`), found as if by accident.

- The cliff moves to the centre of the scene. A cute sheep with glowing blue/turquoise cosmic,
  glistening wool (a parallax texture inside the wool) strolls on it, feeding on grass and
  occasionally staring at the stars.
- Nothing on the page says there is a game. Tapping the sheep is the only way in.
- Tap the sheep: it walks to the centre of the island, then a Start button appears with a
  "How to play" that explains the game.
- Start: the sheep takes aim. Clicks or taps catch falling stars. Ordinary stars are easy;
  rainbow shooting stars with trails are very difficult; gold stars are rare.
- A caught star is drawn into the sheep's wool (space warp, black hole feel) and the wool glows
  as if it absorbed the star.
- A leaderboard, with a scoring system that makes points easy and pleasant to earn and a missed
  rainbow star frustrating. Names come from the account. With no account, the sign-up flow is
  pushed, and the player comes back with the score they just earned on the board.
- No bugs, and nobody can fake a score.
- Not the game: the hero text ("The wait is over / Mpillow is now live. / Our new home is open.
  Come on in." and the "Enter Mpillow" button) leaves the middle of the scene, and the account
  home page gets a small "Step into Explore" card like the one on the landing page.

## Decisions already made

1. **Names.** The game is **Star catch** (`star-catch`, `star_catch`). Its score is
   **stardust**. It is never called "points" in copy or code: **Points** in this codebase is the
   loyalty balance worth S$0.01 each (`CONTEXT.md`, ADR 0030). Stardust has no money value, is
   never written to `points_ledger`, and touches no money path. Copy rules: sentence case, plain
   words, no exclamation marks beyond one celebratory moment, no em dashes.
2. **Where it is drawn.** Inside the existing three.js scene
   (`components/explore/explore-scene.ts`, a toon-shaded island, sea, clouds, sun and moon; no
   external models or textures, everything procedural, `powerPreference: "low-power"`). New code
   goes in new modules beside it, not into that 1,800-line file, which only gains the calls that
   hook them in. No new npm dependencies. No asset files larger than a few KB.
3. **The sky is the visitor's own time of day.** Stars only show at night. When a round starts,
   the scene's sky eases to a night sky for the round and eases back after.
4. **Server decides the score.** The client never sends a score. A round is:
   - `start` (server action): the server draws a random seed, stores a run row (seed, field,
     started_at from the database clock, sim version, the signed-in Customer or a hashed guest
     key from an httpOnly cookie), and returns run id + seed + field.
   - The client builds the round from the seed with a pure, deterministic simulation module
     shared with the server (`lib/star-catch/`), and records every tap as integers:
     `[ms since round start, x, y]` in logical field units.
   - `finish` (server action): sends run id + the tap list. The server re-runs the same
     simulation from its own stored seed and the taps, and that result is the score. The run row
     flips from open to finished exactly once (one UPDATE ... WHERE status = 'open'), and keeps
     the taps and their SHA-256 digest, so any score on the board can be recomputed later from
     (sim version, seed, taps).
   - The simulation uses only integers and `+ - * /` on doubles, and a seeded integer PRNG. No
     `Math.sin`, `Math.cos`, `Math.pow`, `Math.exp`, `Date`, or anything else that can differ
     between engines. Star paths are polynomials (lines, quadratic Béziers).
   - The field is a logical rectangle in integer units, mapped to the screen with one uniform
     scale. Two fields: `wide` (desktop, landscape) and `tall` (phone portrait), chosen by the
     client at `start` and stored with the run.
   - Server-side bounds: a tap cannot be later than the server's own elapsed time (plus a small
     tolerance), a run cannot finish after its deadline, tap count and tap spacing are capped,
     starts are rate-limited per Customer and per IP (`lib/rate-limit.ts`).
   - No pause. The round runs on the wall clock; a hidden tab keeps losing time.
5. **Leaderboard.** Best run per Customer, "This week" (Monday 00:00 Singapore time) and "All
   time". The name shown is the Customer's first name and the initial of their last name, read
   by the server from the account, never sent by the client.
6. **Guests.** A guest can play. Their finished run is kept under the hashed guest key. The
   result screen offers the existing sign-in form (`components/auth/login-form.tsx`,
   `LoginForm audience="customer" nextPath=...`, as `components/explore/explore-flower-dialog.tsx`
   does); they come back to `/explore?stars=1`, signed in, and a server action moves the runs
   held under that cookie to their Customer and shows their place.
7. **React rules of this repo.** No `useEffect`/`useLayoutEffect` outside `hooks/` and
   `components/ui/` (lint rule `mp/no-effect`; `eslint-suppressions.json` must never grow). The
   game's state lives in a plain TypeScript store that React reads with `useSyncExternalStore`.
   No code comments except `ponytail:` ones.
8. **Reduced motion** (`prefers-reduced-motion`): the sheep is still there and the game still
   playable, with the warp, shake and trails replaced by short fades.
9. **Keyboard and screen readers:** a visually hidden, focusable button reaches the game (as
   "Pick a flower" does today).

## What each spec must be

One markdown file in this folder, at most about 350 lines, concrete enough that an engineer who
has never spoken to you builds the same thing: numbers, colours as hex, durations in ms, names
of states and transitions, formulas. No essays, no alternatives menus: one recommendation, and
"Open question:" lines only for what the owner really has to decide. Read the code you depend on
before you write. Do not edit any file outside `.claude/PRD-star-catch/design/`.
