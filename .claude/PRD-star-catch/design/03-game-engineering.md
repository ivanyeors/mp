# Star catch: game engineering

Simulation, protocol, data model and abuse limits, inside `00-frame.md`. The rules table is `05` section 3 and the flow is
`05` section 1, as on disk on 2026-12-20; `RULES` below encodes that table, and a **Reading** marks where `05` leaves a choice
and this spec makes it. Everything here was run before it was written: a scratch sim of these rules (20,000 seeds, 30 M
positions against BigInt, 3,000 property cases) and, on Postgres 16, the migration twice, the assertions of section 7 and six
concurrent finishes of one run, which gave exactly one `finished`.

## 1. The simulation module `lib/star-catch/`

**Core** (deterministic, shared by client and server): `rules.ts` (`StarKind`, `Rules`, `RULES`, `multiplier`), `prng.ts`
(`rng`), `field.ts` (`FieldId`, `FIELDS`, `isFieldId`), `schedule.ts` (`Star`, `buildStars`), `path.ts` (`starX`, `starY`),
`round.ts` (`Round`, `SimEvent`, `Result`, `createRound`, `advance`, `tapAllowed`, `tap`, `end`, `replay`). **View** (floats
allowed, never called by core): `view.ts` (`ViewRect`, `fitField`, `fieldToView`, `viewToField`, `starPosF`). **Other:**
`version.ts` (`SIM_VERSION = 1`, `BOARD_VERSIONS = [1]`, `SIM_SOURCE_SHA256`), `plausible.ts` (`plausibilityFlags`; imported
by the action only, so not in the bundle), `server.ts` (cookie, RPC wrappers, protocol constants), `store.ts` (section 8),
`determinism.check.ts`, `__tests__/`.

```ts
export const FIELDS = { tall: { w: 900, h: 1200 }, wide: { w: 1600, h: 800 } } as const;   // 3:4 and 2:1, as 05 section 2
export type StarKind = "star" | "gold" | "rainbow";      // `Rules` is the shape of this literal: numbers, readonly arrays
export const RULES: Rules = { durationMs: 60000, maxTaps: 600, minTapGapMs: 20, hitLagsMs: [0],
  kinds: { star:    { base: 10,  radius: { tall: 102, wide: 58 }, rank: 1, cueMs: 0 },     // 44 px on a 390 px field; 40 px on 552 px height
           gold:    { base: 50,  radius: { tall: 83,  wide: 46 }, rank: 2, cueMs: 0 },     // 36 px; 32 px
           rainbow: { base: 150, radius: { tall: 69,  wide: 41 }, rank: 3, cueMs: 400 } }, // 30 px; 28 px; the 400 ms twinkle
  combo: { steps: [5, 12, 21, 32], emptyIgnoreMs: 250, nearFactor: 2 }, rush: { ms: 6000, times: 2 },
  bonus: { steadyMinCatches: 20, steadyPer: 20, steadyFloorPct: 60, sweep: 1000 },
  spawn: { star: { firstMs: 800, gapBase: 1000, gapDiv: 125, jitter: [-100, 99], lifeBase: 2800, lifeDiv: 100, xPct: [8, 92], driftPct: 12 },
    gold: { windows: [[6000, 16000], [16000, 26000], [26000, 36000], [36000, 46000], [46000, 56000]], lifeMs: 1700, bowPct: 25 },
    rainbow: { windows: [[12000, 20000], [25000, 33000], [38000, 46000], [51000, 53500]], lifeMs: 1100, padPct: 4,
      shapes: [[920, 603], [880, 660], [840, 710], [800, 755], [760, 795]], bowPct: [5, 15] } } };
```
Units: 1 px of `05` is 900/390 units on `tall` and 800/552 on `wide`. Measured over 20,000 seeds: 74 to 80 common stars (`05`
estimates 75 to 79), always 5 gold and 4 rainbow, 86 stars on average, every position inside the field, nothing alive past
60,000 ms. A flawless round totals 10,290 to 12,970 by seed (`05`'s own model: 10,300 to 12,800), so the two readings agree.

**PRNG.** Mulberry32: 32-bit integer operations only. One stream per purpose, so streams never shift each other.
```ts
export function rng(seed: number, stream: number): Rng {
  let a = (seed ^ Math.imul(stream, 0x9e3779b1)) >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) >>> 0; };
  const below = (n: number) => Math.floor((next() * n) / 4294967296);          // n <= 2^20: the product is < 2^52, exact
  return { next, below, range: (lo, hi) => lo + below(hi - lo + 1) };          // inclusive
}
```
Vectors: `rng(1, 1).next() === 2197834832`; a fresh `rng(1, 1).below(1000) === 511`; `rng(0xffffffff, 4).range(-5, 5) === -1`.

**Spawn schedule** `buildStars(rules, seed, field): Star[]`. `w, h = FIELDS[field]`; `S = min(w, h)`; `pct(n, p) = floor(n * p /
100)`; `xLo = pct(w, 8)`, `xHi = pct(w, 92)`, `drift = pct(w, 12)`; `r` = the kind's radius. Draws in exactly this order:
1. Stream 1, stars. `t = firstMs`. Loop: `life = lifeBase - floor(t / lifeDiv)`; stop if `t + life > durationMs`;
   `x0 = range(xLo, xHi)`; `x2 = clamp(x0 + range(-drift, drift), xLo, xHi)`; a line `(x0, 0)` to `(x2, h)`;
   `t += gapBase - floor(t / gapDiv) + range(jitter)`. **Reading:** the gap uses the time of the star just placed, and a
   star's centre runs from the top edge `y = 0` to the bottom edge `y = h` (that is what gives `05`'s 186 to 234 px/s).
2. Stream 2, gold, for each window `[a, b)`: `spawn = a + below(b - a)`; `x0`, `x2` as a star; `x1 = clamp(floor((x0 + x2) /
   2) + range(-pct(w, 25), pct(w, 25)), 0, w)`; a curve `(x0, 0)`, `(x1, floor(h / 2))`, `(x2, h)`.
3. Stream 3, rainbow, for each window: `spawn = a + below(b - a)`; `shape = shapes[below(5)]`; `dx = floor(S * shape[0] /
   1000)`, `dy = floor(S * shape[1] / 1000)` (each pair has `dx² + dy² = (1.1 S)²` within 0.1%: the chord `05` asks for, with
   no square root); `pad = pct(S, 4)`; `fromLeft = below(2) === 0`; `xa = range(pad, w - pad - dx)`; `y0 = range(pad, h - pad -
   dy)`; `lift = range(pct(S, 5), pct(S, 15))`. `P0 = (fromLeft ? xa : w - xa, y0)`, `P2 = (fromLeft ? xa + dx : w - xa - dx,
   y0 + dy)`, `P1 = (floor((P0.x + P2.x) / 2), floor((P0.y + P2.y) / 2) - lift)`. All three are inside the field, so the curve is.
4. Sort by `(spawnMs, generation order)` with an explicit comparator; `index` is the position. `Star = { index, kind, spawnMs,
   lifeMs, endMs = spawnMs + lifeMs, radius, curve, x0, y0, x1, y1, x2, y2 }`, all integers.

**Kinematics.** `e` is integer ms since spawn, `0 <= e < L` (`L = lifeMs`), `u = L - e`. Line: `x = floor((u*x0 + e*x2) / L)`.
Curve: `x = floor((u*u*x0 + 2*u*e*x1 + e*e*x2) / (L*L))`. `y` alike.
- Bit-identical by construction: every operand is an integer and every product and sum is below 2^53 (the largest,
  `L² * coord`, is under 5e9), so `+ - *` are exact. For integers `|a| < 2^53`, `b > 0`, the double `a / b` is within `2^-53 *
  |a / b|` of the true quotient, which is at least `1/b` from the next integer unless it is one, so `Math.floor(a / b)` is the
  true floor on every engine. Positions are integers.
- No trig: paths are polynomials in `e`, hit tests compare squared distances, nothing in the sim rotates.
- The renderer draws with `starPosF(star, eFloat)`: the same polynomial at a fractional `e`, without the floor, also for the
  fade-in above and burn-out below the field (`e < 0`, `e > L`). `round.ts` never calls it, so interpolation cannot touch a
  score. A trail's direction is the derivative `2u(P1 - P0) + 2e(P2 - P1)`; normalising it (sqrt, atan2) is scene code.
- Constraint on the scene: stars are drawn in a screen-space layer at exactly `fieldToView(starPosF(...))`, not on a plane
  that camera parallax can move, or what the player sees is not what is scored.

**Field to viewport** (`view.ts`; `rect` is `05`'s field region, in CSS px): `s = min(rect.width / w, rect.height / h)`; `ox =
rect.left + (rect.width - w*s) / 2`; `oy = rect.top + (rect.height - h*s) / 2`. `fieldToView(x, y) = (ox + x*s, oy + y*s)`.
`viewToField`: `x = Math.floor((clientX - ox) / s + 0.5)`, `y` alike (round half up). The field is `wide` when `rect.width >=
rect.height` at `start`, else `tall`, and is fixed for the run: a resize or rotation only recomputes the fit. Floats exist
only here; the tap list is integers.

**The reducer** (`round.ts`). `taps` is flat: `[t0, x0, y0, t1, x1, y1, ...]`.
```ts
export type SimEvent =
  | { type: "catch"; t: number; tap: number; star: number; kind: StarKind; points: number; combo: number; mult: number; rush: boolean; d2: number }
  | { type: "near"; t: number; tap: number; star: number }            // near miss on a live rainbow: no effect
  | { type: "empty"; t: number; tap: number; combo: number }          // combo after the drop
  | { type: "escape"; t: number; star: number; kind: StarKind; mult: number };
export interface Result { total: number; catchPoints: number; steadyAim: number; sweep: number; accuracy: number;
  caught: Record<StarKind, number>; spawned: Record<StarKind, number>; emptyTaps: number; nearMisses: number;
  bestCombo: number; rainbowLoss: number; taps: number }
export function multiplier(rules: Rules, combo: number): number;                // 1 + how many steps are <= combo
export function createRound(rules: Rules, seed: number, field: FieldId): Round;
export function advance(round: Round, t: number): void;                         // escapes with endMs <= t
export function tapAllowed(round: Round, t: number, x: number, y: number): boolean;
export function tap(round: Round, t: number, x: number, y: number): boolean;    // false: not a tap, state untouched
export function end(round: Round): Result;                                      // advance(durationMs), bonuses, freeze
export function replay(rules: Rules, seed: number, field: FieldId, taps: readonly number[]):
  { result: Result; events: SimEvent[]; round: Round } | null;                  // null: some tap was not allowed
```
- `replay` is `createRound`, `tap` per triple, `end`: the server's verdict runs the functions the client ran live.
- `tapAllowed`: round not ended; `round.taps < maxTaps`; `0 <= t < durationMs`; `t >= round.now`; `t - lastTapMs >=
  minTapGapMs`; `t >= ignoreUntil`; `0 <= x <= w`; `0 <= y <= h`. A tap outside the field is not a tap (`05`: the sheep, the HUD).
- `advance(t)`: stars in `(endMs, index)` order; each uncaught one with `endMs <= min(t, durationMs)` emits `escape` with the
  multiplier at that moment. Nothing else changes: no escape breaks a combo. A star is alive for `spawnMs <= t < endMs`;
  those still alive at `durationMs` are neither caught nor escaped.
- `tap`: `advance(t)`, then for each alive, uncaught star `d2` = the least squared distance from `(x, y)` to its position at
  `e = t - lag - spawnMs` over the `lag` in `hitLagsMs` with `e >= 0`; in reach when `d2 <= radius²`. The winner is the
  highest `rank`, then the smallest `d2`, then the lowest `index`. One tap catches at most one star, and `caught[index]` is
  set, so no star is caught twice.
- Catch: `before = combo`; `combo += 1`; `mult = multiplier(combo)`; `rush = t < rushUntil`; `points = base * mult * (rush ? 2
  : 1)`. Then gold: `combo = max(combo, first step > before)` when there is one; rainbow: `rushUntil = t + rush.ms`.
  **Reading:** a gold's own stardust uses the multiplier before its jump.
- Nothing in reach: if a live, uncaught rainbow has `d2 <= (nearFactor * radius)²`, `near` and nothing else (**Reading:** no
  ignore window after it). Otherwise `empty`: `m = multiplier(combo)`; `combo = m <= 2 ? 0 : steps[m - 3]`; `ignoreUntil = t +
  emptyIgnoreMs`.
- `end`: `catches` = all caught; `accuracy = floor(100 * catches / (catches + emptyTaps))`, 0 with neither; `steadyAim =
  catches >= 20 ? 20 * max(0, accuracy - 60) : 0`; `sweep = 1000` when every spawned rainbow was caught; `total = catchPoints +
  steadyAim + sweep`. `rainbowLoss` = for each rainbow `escape` at `T`: `150 * mult` plus the `points` of every catch with `T
  <= t < T + 6000` and `rush` false; plus 1,000 when exactly one escaped.
- Live: each frame the store calls `advance(round, floor(now - t0))`. A press at `ev = floor(timeStamp - t0)` is dropped when
  `ev < ignoreUntil`; else recorded at `t = max(ev, round.now, lastTapMs + minTapGapMs)` if `t - ev <= 40` and `tap()` returns
  true. The clamp keeps the two sides equal (the client never applies an escape and then records a tap dated before it),
  and the 20 ms spacing delays the second finger of a two-finger tap by one frame at most; it is never lost.

**`SIM_VERSION`.** A change to `RULES` or a core file that can change any result for any input bumps it, regenerates the
golden vectors and updates `SIM_SOURCE_SHA256`. A run keeps the version it started with, and a score is only recomputed with
the code of that version (git history). `BOARD_VERSIONS` lists the versions ranked together: a fix that leaves the scale
alone appends; a change of values replaces the list (a new board).

## 2. Determinism proof obligations

`lib/star-catch/determinism.check.ts` (run by `pnpm checks`) parses every `.ts` in the folder with `ts.createSourceFile` and
fails on a file it cannot classify. In **core** files it rejects:
- any `Math` member but `floor`, `imul`, `min`, `max`; `/` unless it is the whole argument of `Math.floor(`; `**`; `%`; a
  numeric literal that is not an integer; `Infinity`; `NaN`;
- the identifiers `Date`, `performance`, `Intl`, `crypto`, `globalThis`, `window`, `document`, `navigator`, `process`,
  `console`, `fetch`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `Promise`, `Symbol`, `Number`, `BigInt`,
  `parseInt`, `parseFloat`, `JSON`, `Object`, `Reflect`, `eval`, `Function`, any typed array;
- `async`, `await`, generators, `for...in`, `new`, `class`, `try`, `delete`, regex literals, tagged templates; `.sort(`
  without exactly one comparator, `.toFixed`, `.toPrecision`, `.toLocaleString`, `.localeCompare`, `.toString(`;
- an import that is not `./` to another core file; `export default`; a top-level `let` or `var`.

`view.ts` has the same bans less the `/` and integer-literal rules. The check also asserts from `RULES` that `maxLifeMs² *
maxCoord * 4 < 2^53` and every `below(n)` has `n <= 2^20`; that the SHA-256 of the core files' text equals `SIM_SOURCE_SHA256`
(the failure says: bump `SIM_VERSION` unless no result can change); and runs its own bad and good snippets first.

**Golden vectors.** `__tests__/golden.test.ts` reads `__tests__/golden.json` (`{ sim, cases: [{ name, seed, field, taps,
scheduleSha256, result, eventsSha256 }] }`) and fails if `sim !== SIM_VERSION` or a case differs. Cases: seeds `0` and
`4294967295` with no taps, both fields; seed `20261220`, both fields, a tap on each star's centre 300 ms after it spawns (a
flawless round); a near miss; an empty tap at each multiplier and a tap inside its 250 ms; a gold at combo 0, 4, 7 and 40;
taps at `endMs - 1` and `endMs`; a rainbow beating a nearer gold; two taps 20 ms apart; 600 taps; exactly one rainbow escaped;
one run recorded on a real phone. Plus the PRNG vectors.

**Properties.** `__tests__/property.test.ts` (`fast-check`, 2,000 runs each): (a) live equals batch: random steps, each a tap
or an `advance` at a non-decreasing time, some taps aimed at or just beside a live star; replaying the taps the live round
accepted gives the same `Result` and `events`; (b) `starX`/`starY` equal BigInt floor division; (c) `catchPoints` is the sum
of catch `points`, `total` a multiple of 10; (d) a tap `tapAllowed` refuses changes nothing; (e) `buildStars` keeps every
position inside the field and every `endMs <= 60000`, with 5 gold and 4 rainbow.

## 3. The protocol

Server actions in `app/[lang]/explore/star-catch-actions.ts`. Each body is one `try`; its `catch` logs `[star-catch] <action>
failed: <message>` and returns `{ state: "unavailable" }`. Nothing is thrown to the client.
- **Constants** (`server.ts`): `DEADLINE_MS = 189000` (`05`: 8,000 for the start answer + 1,000 "Ready" + 60,000 round +
  120,000 to save), `TAP_TOLERANCE_MS = 250`, `BOARD_LIMIT = 20`, `GUEST_COOKIE = "mp_sc_guest"`.
- **Guest key:** `randomBytes(32).toString("base64url")` (43 characters), set by `startStarCatch` only once the run row
  exists: `httpOnly`, `secure` in production, `sameSite: "lax"`, `path: "/"`, `maxAge` 7 days. The database holds only its
  SHA-256 hex. A cookie that does not match `^[A-Za-z0-9_-]{43}$` is treated as absent.
- **Owner:** when `getAuthUser()` returns a user, `customerId = (await getCurrentCustomerId()) ?? (await
  linkCustomerToAuthUser(user, { locale })).id` (as `claimExplorePoints`), else null. `guestHash` = hash of a valid cookie, else null.
- **Rate limits** (`rateLimitExceeded`; the IP from `await headers()`: add `ipFromHeaders(h: Headers)` to `lib/rate-limit.ts`
  and have `clientIp` call it). Start: 40 per 10 min per IP, 12 per 10 min and 200 per day per owner (Customer id, or `g:` +
  guest hash). Finish: 80 per 10 min per IP. Board, claim and name: 30 per min per IP.

```ts
type RunResult = Result;                                           // the sim's, stored whole as `stats`; `score` is its total
type Placed = { result: RunResult; guest: boolean; best: { before: number | null; isNew: boolean };
  week: { rank: number; above: { name: string; stardust: number } | null } | null;   // null: not ranked this week
  wouldRank: number | null;                                        // guests: this week's place for this total
  shownAs: string | null; needsName: boolean; onBoard: boolean };
startStarCatch(input: { field: FieldId; sim: number; lang: string }): Promise<
  | { state: "started"; runId: string; seed: number; field: FieldId; durationMs: number; guest: boolean; best: number | null }
  | { state: "stale" } | { state: "busy" } | { state: "off" } | { state: "rejected" } | { state: "unavailable" }>
finishStarCatch(input: { runId: string; taps: number[] }): Promise<
  | ({ state: "done" } & Placed) | { state: "rejected" } | { state: "expired" } | { state: "stale" } | { state: "unavailable" }>
claimStarCatchRuns(input: { lang: string }): Promise<
  | ({ state: "claimed"; moved: number } & Placed) | { state: "nothing" } | { state: "signed_out" } | { state: "unavailable" }>
saveStarCatchName(input: { first: string; last: string }): Promise<
  | { state: "saved"; shownAs: string; week: Placed["week"] } | { state: "invalid" } | { state: "signed_out" } | { state: "unavailable" }>
readStarCatchBoard(input: { range: "week" | "all" }): Promise<
  | { state: "ok"; range: "week" | "all"; rows: { rank: number; name: string; score: number; you: boolean }[]; players: number;
      best: number | null; wouldRank: number | null; resetsAt: string }   // best: the caller's own, guest or Customer
  | { state: "unavailable" }>
```
**`startStarCatch`, in order:** (1) `isFieldId(field)` and `Number.isInteger(sim)`, else `rejected`. (2) `sim !== SIM_VERSION`
→ `stale`. (3) Owner: the Customer, else the cookie's hash, else a new key. (4) A start limit hit → `busy`. (5)
`star_catch_start(customerId, guestHash, field, SIM_VERSION, DEADLINE_MS)`; its `off` and `busy` pass through. (6) Set the
cookie if the key is new; return `started` with `best` from `star_catch_viewer` (null if that read fails). The database
draws the seed and stamps `started_at`.

**`finishStarCatch`, in order.** `rejected` is deliberately one state for every reason:
1. `runId` matches the UUID pattern; `taps` is an array with `length % 3 === 0`, `length <= 3 * maxTaps`, every element
   `Number.isInteger` → else `rejected`. Body cap: Next's 1 MB server-action limit is left as it is; after this step the
   canonical JSON is at most 9,601 bytes.
2. Finish limit hit → `unavailable` (the client retries).
3. No Customer and no valid cookie → `rejected`.
4. `star_catch_run(runId, customerId, guestHash)` returns no row (unknown id, or someone else's) → `rejected`. In parallel,
   `star_catch_viewer` gives `best.before` and `shownAs`.
5. Row already `finished`: `sha256(canonical) === taps_sha256` → `done` from the stored result (an idempotent retry), else `rejected`.
6. `row.sim_version !== SIM_VERSION` → `stale`.
7. `row.expired` → `expired`.
8. The last tap's ms `> row.elapsed_ms + TAP_TOLERANCE_MS` → `rejected`.
9. `replay(RULES, row.seed, row.field, taps) === null` (order, spacing, ignore window, range, count) → `rejected`.
10. `flags = plausibilityFlags(round, taps)` (section 4); no reply reveals them.
11. `star_catch_finish(...)` with the flat array, its digest, the last tap ms, the tolerance, `result.total` as the score, the
    `Result` as `p_stats`, and `flags`. It repeats 7 and 8 on the database clock inside the single `UPDATE ... WHERE status
    = 'open'`. `finished` or `replayed` → `done`; `gone` or `early` → `rejected`; `expired` → `expired`.
12. `week` for a Customer (`star_catch_board(customerId, true, 1, BOARD_VERSIONS)`: the viewer's row and the one above) or
    `wouldRank` for a guest (`star_catch_place`). If this read fails the reply is still `done`, with `null`.

`needsName` = a Customer with `shownAs` null; `onBoard` = a Customer with a name (it does not betray a flag). `canonical` is
`"[" + taps.join(",") + "]"`; the digest is its SHA-256 in hex. For every finished row,
`encode(sha256(convert_to(replace(taps::text, ' ', ''), 'UTF8')), 'hex') = taps_sha256`.
**`saveStarCatchName`:** signed in, else `signed_out`; both names NFC-normalised, trimmed, inner spaces collapsed, and matching
`^\p{L}[\p{L} '’-]{0,29}$` (`u` flag), else `invalid`; `star_catch_set_name` fills only what the account lacks.
- **Clock.** The client's `t0` is always later than `started_at` (reply travel plus "Ready"), so an honest tap is never
  ahead of server elapsed; 250 ms covers timer drift. A tap list cannot run ahead of real time: a full round costs at least
  60 s of wall clock. No finish after `deadline_at`. A run left or abandoned stays `open`, counts towards its owner's three
  open rounds until its deadline, and is deleted a day later.
- **Two finishes at once.** The second `UPDATE` waits on the row lock, then matches nothing; the function reads the row and
  answers `replayed` (same digest) or `gone`.
- **Stored** per run: owner (Customer id or guest hash), seed, field, sim version, `started_at`, `deadline_at`,
  `finished_at`, taps (jsonb flat array), digest, score, stats, `flags`, `eligible`, `claimed_at`. **Not stored:** IP, user
  agent, the name (read from `customers` when the board is read, so a rename or deletion shows at once). `rate_limit_hits`
  holds the IP for at most a day, as for every limited route. **Kept:** open runs until a day past their deadline; guest
  runs 7 days; a Customer's runs 35 days, then only their best eligible run per sim version (`star_catch_sweep`).
  `mp_sc_guest` goes on the privacy policy's cookie list.
- **Cookie side effect.** Setting or deleting a cookie in an action makes Next re-render the page payload with the reply;
  `ExploreExperience` already treats its props as initial values, and the game's state lives in the store.

## 4. Threat model

**Plausibility flags** (`plausible.ts`; each marks only what no person does). A flagged run is stored, scored and shown to
its player as normal, own best included, with `eligible = false`: it is never ranked, and no reply says so.
- `1` dead centre: at least 15 catches, at least 80% of them with `d2 <= 9` (within 3 units, about 1 to 2 px).
- `2` instant: at least 5 catches with `t - (spawnMs - cueMs) < 120` whose tap has no earlier tap from the last 400 ms within
  250 units (the pointer reached a new place faster than sight allows).
- `4` metronome: at least 40 taps with at most 3 distinct gaps between consecutive taps.

Run on 2,000 synthetic rounds each: centre-tapping and instant bots are always flagged; human-like players (aim error 5 to
25 units, reaction from 300 ms) never are. **A bot that adds 10 units of aim noise and waits 250 to 450 ms is not flagged and
totals what a flawless round does (median 11,230).**

| Attack | Verdict | How |
|---|---|---|
| Post a made-up score | Stopped | No action accepts a score; it is the replay of the stored seed and the taps. |
| Replay a good run's taps | Stopped | Taps only score against their own run's seed; on another seed they are empty taps. |
| Finish the same run twice | Stopped | One `UPDATE ... WHERE status = 'open'`; the same taps get the stored result back, others `rejected`. |
| Finish someone else's run | Stopped | The row must match the caller's Customer id or guest hash; knowing a run id is not enough. |
| Bigger hit radius or slower stars in the client | Stopped | The server replays with its own rules; an edited client only disagrees with the verdict. |
| Slow the clock, pause the tab | Bounded | Pausing loses time. Slow motion is capped near 3x by `deadline_at` (the price of `05`'s 2 minutes to save); tighter needs taps streamed mid-round. |
| Compute a perfect tap list from the seed | **Not stopped** | Bounded by 60 s of real time per run, start limits, three open rounds, the flags, `star_catch_blocks`. The score can never exceed a flawless round's. |
| Bot in a real browser | **Not stopped** | As above. The main control: stardust buys nothing, so the only prize is a name on a list. |
| Many accounts on the board | Bounded | One row per Customer, each needing a confirmed email, a name and a real 60 s; per-IP start limit; blocks. |
| Start until the seed is lucky | Bounded | 12 starts per 10 min; gold and rainbow counts are fixed, so a seed is worth about 2,700 of 13,000 at most. |
| Flood `start` | Bounded | Per-IP and per-owner limits, three open rounds per owner, about 200 bytes a row, the sweep. |
| Supabase client in the browser | Stopped | RLS on, no policy, no grant to anon or authenticated, functions for `service_role` only. |
| Name spoofing | Stopped, bounded | No game action accepts a display name. The name step writes the account's own name once, letters only; the board cuts it to 16 characters and an initial, never an email, as plain text; blocks. |
| A later, worse run lowers the best | Stopped | Runs are append-only, the board is the best per Customer by query, nothing rewrites a finished result. |
| Stale client after a rules change | Stopped | `sim` is checked at start and the row's version at finish: `stale`, and the page asks for a reload. |
| One guest run claimed by two accounts | Stopped | The claim clears the guest hash in the same `UPDATE`. |

## 5. Data model

`supabase/migrations/20261221100000_star_catch.sql`. The board is a query, not a best-score table: one source of truth,
nothing to drift, and `distinct on` over the partial index takes milliseconds below 100,000 finished runs (the sweep keeps it
far lower). Customer deletion in this schema is a plain `delete` with cascades (as in `customer_import_undo`), so `on delete
cascade` removes a deleted Customer's runs and block. The migration only inserts, creates, alters, revokes and grants when
applied, so `scripts/migration-data-change.check.ts` needs no first-line declaration (run against it: no finding). `resetsAt`
is computed in the action from the fixed UTC+8 offset. Staff block someone with one `insert` into `star_catch_blocks` in the
SQL editor; no Admin Panel screen in this slice.

```sql
-- Star catch: the hidden game on /explore (PRD-star-catch; owner, 2026-12-20). The server decides every
-- score: a round is one row (the seed the database drew, the field, the sim version, the start on the
-- database clock); the browser sends back only its taps, the server replays them (lib/star-catch) and
-- star_catch_finish() flips the row from open to finished exactly once, keeping the taps and their SHA-256.
-- Stardust is not Points: nothing here touches points_ledger. A run belongs to a Customer or to a guest key
-- (the SHA-256 of an httpOnly cookie), never both. No IP address or user agent is stored. Server-only: RLS
-- on with no policy, nothing granted to anon or authenticated, functions for service_role alone. Idempotent.
insert into public.site_settings (key, value) values ('star_catch_enabled', 'true') on conflict (key) do nothing;

create table if not exists public.star_catch_runs (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid null references public.customers(id) on delete cascade,
  guest_key_hash text null check (guest_key_hash ~ '^[0-9a-f]{64}$'),
  status         text not null default 'open' check (status in ('open', 'finished')),
  sim_version    integer not null check (sim_version > 0),
  field          text not null check (field in ('wide', 'tall')),
  seed           bigint not null check (seed between 0 and 4294967295),
  started_at     timestamptz not null default now(),
  deadline_at    timestamptz not null,
  finished_at    timestamptz null,
  taps           jsonb null check (taps is null or jsonb_typeof(taps) = 'array'),
  taps_sha256    text null check (taps_sha256 ~ '^[0-9a-f]{64}$'),
  score          integer null check (score >= 0),
  stats          jsonb null check (stats is null or jsonb_typeof(stats) = 'object'),
  eligible       boolean not null default true,
  flags          smallint not null default 0,
  claimed_at     timestamptz null,
  constraint star_catch_runs_owner check (num_nonnulls(customer_id, guest_key_hash) = 1),
  constraint star_catch_runs_result check (
    (status = 'open' and num_nonnulls(finished_at, taps, taps_sha256, score, stats) = 0)
    or (status = 'finished' and num_nulls(finished_at, taps, taps_sha256, score, stats) = 0))
);
create index if not exists star_catch_runs_best_idx on public.star_catch_runs (customer_id, score desc, finished_at)
  where status = 'finished' and eligible and customer_id is not null;
create index if not exists star_catch_runs_open_idx on public.star_catch_runs (customer_id) where status = 'open';
create index if not exists star_catch_runs_guest_idx on public.star_catch_runs (guest_key_hash) where guest_key_hash is not null;
alter table public.star_catch_runs enable row level security;
revoke all on public.star_catch_runs from anon, authenticated;
-- A Customer that Staff keep off the board (a rude name, a bot). Still scored, never ranked.
create table if not exists public.star_catch_blocks (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  note        text null,
  created_at  timestamptz not null default now()
);
alter table public.star_catch_blocks enable row level security;
revoke all on public.star_catch_blocks from anon, authenticated;
-- The name on the board: first name (16 characters at most) and last initial. Null without a usable first name.
create or replace function public.star_catch_display_name(p_first text, p_last text)
returns text language sql immutable set search_path = public as $$
  with c as (
    select btrim(regexp_replace(coalesce(p_first, ''), '[[:cntrl:][:space:]]+', ' ', 'g')) as f,
           btrim(regexp_replace(coalesce(p_last, ''), '[[:cntrl:][:space:]]+', ' ', 'g')) as l),
  n as (
    select case when c.f like '%@%' then '' else btrim(left(c.f, 16)) end as f,
           case when c.l like '%@%' then '' else upper(left(c.l, 1)) end as l from c)
  select case when n.f = '' then null else n.f || case when n.l = '' then '' else ' ' || n.l || '.' end end from n;
$$;
-- Rounds nobody can finish or claim any more, and rounds over 35 days old that are not their Customer's best.
create or replace function public.star_catch_sweep()
returns void language sql volatile security definer set search_path = public as $$
  delete from star_catch_runs where status = 'open' and deadline_at < now() - interval '1 day';
  delete from star_catch_runs where customer_id is null and started_at < now() - interval '7 days';
  delete from star_catch_runs r
   where r.customer_id is not null and r.status = 'finished' and r.finished_at < now() - interval '35 days'
     and (not r.eligible or exists (
       select 1 from star_catch_runs b
        where b.customer_id = r.customer_id and b.status = 'finished' and b.eligible
          and b.sim_version = r.sim_version and b.id <> r.id
          and (b.score, r.finished_at, r.id) > (r.score, b.finished_at, b.id)));
$$;
-- reason: 'started', or why not: 'off' (the switch), 'busy' (three open rounds of this owner inside their deadline).
create or replace function public.star_catch_start(
  p_customer_id uuid, p_guest_key_hash text, p_field text, p_sim_version integer, p_deadline_ms integer)
returns table (run_id uuid, seed bigint, reason text)
language plpgsql volatile security definer set search_path = public as $$
declare
  v_id   uuid;
  v_seed bigint := ('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint;
begin
  if num_nonnulls(p_customer_id, p_guest_key_hash) <> 1 or p_deadline_ms is null
     or p_deadline_ms not between 1000 and 600000 then
    raise exception 'A round has one owner and a deadline' using errcode = 'invalid_parameter_value';
  end if;
  if coalesce((select lower(btrim(value)) from site_settings where key = 'star_catch_enabled'), 'false') <> 'true' then
    return query select null::uuid, null::bigint, 'off'::text; return;
  end if;
  -- One start at a time for this owner, so the count below holds for the insert.
  perform pg_advisory_xact_lock(hashtext('star_catch:' || coalesce(p_customer_id::text, p_guest_key_hash)));
  if (select count(*) from star_catch_runs r
       where r.status = 'open' and r.deadline_at > now()
         and (r.customer_id = p_customer_id or r.guest_key_hash = p_guest_key_hash)) >= 3 then
    return query select null::uuid, null::bigint, 'busy'::text; return;
  end if;
  insert into star_catch_runs (customer_id, guest_key_hash, sim_version, field, seed, deadline_at)
  values (p_customer_id, p_guest_key_hash, p_sim_version, p_field, v_seed, now() + p_deadline_ms * interval '1 millisecond')
  returning id into v_id;
  if random() < 0.02 then perform star_catch_sweep(); end if;
  return query select v_id, v_seed, 'started'::text;
end;
$$;
-- What the server needs to replay a round, or its stored result. No row unless the caller owns it.
create or replace function public.star_catch_run(p_run_id uuid, p_customer_id uuid, p_guest_key_hash text)
returns table (status text, sim_version integer, field text, seed bigint, elapsed_ms bigint, expired boolean,
               taps_sha256 text, score integer, stats jsonb, eligible boolean)
language sql stable security definer set search_path = public as $$
  select r.status, r.sim_version, r.field, r.seed, floor(extract(epoch from (now() - r.started_at)) * 1000)::bigint,
         r.status = 'open' and now() > r.deadline_at, r.taps_sha256, r.score, r.stats, r.eligible
    from star_catch_runs r
   where r.id = p_run_id and (r.customer_id = p_customer_id or r.guest_key_hash = p_guest_key_hash);
$$;
-- The one write of a result. reason: 'finished' (this call flipped the row), 'replayed' (already finished with
-- these same taps: the stored result comes back, nothing changes), or why not: 'gone' (no such round for this
-- owner, or finished with other taps), 'expired' (past its deadline), 'early' (a tap ahead of the database clock).
create or replace function public.star_catch_finish(
  p_run_id uuid, p_customer_id uuid, p_guest_key_hash text, p_taps jsonb, p_taps_sha256 text,
  p_last_tap_ms integer, p_tolerance_ms integer, p_score integer, p_stats jsonb, p_flags integer)
returns table (reason text, score integer, stats jsonb, eligible boolean)
language plpgsql volatile security definer set search_path = public as $$
declare
  r record;
begin
  update star_catch_runs u
     set status = 'finished', finished_at = now(), taps = p_taps, taps_sha256 = p_taps_sha256,
         score = p_score, stats = p_stats, flags = p_flags,
         eligible = p_flags = 0 and not exists (select 1 from star_catch_blocks b where b.customer_id = u.customer_id)
   where u.id = p_run_id and u.status = 'open'
     and (u.customer_id = p_customer_id or u.guest_key_hash = p_guest_key_hash)
     and now() <= u.deadline_at
     and coalesce(p_last_tap_ms, 0) <= extract(epoch from (now() - u.started_at)) * 1000 + p_tolerance_ms
  returning u.score, u.stats, u.eligible into r;
  if found then
    return query select 'finished'::text, r.score, r.stats, r.eligible; return;
  end if;
  select u.status, u.taps_sha256, u.score, u.stats, u.eligible, now() > u.deadline_at as late into r
    from star_catch_runs u
   where u.id = p_run_id and (u.customer_id = p_customer_id or u.guest_key_hash = p_guest_key_hash);
  if not found or (r.status = 'finished' and r.taps_sha256 <> p_taps_sha256) then
    return query select 'gone'::text, null::integer, null::jsonb, null::boolean;
  elsif r.status = 'finished' then
    return query select 'replayed'::text, r.score, r.stats, r.eligible;
  else
    return query select case when r.late then 'expired' else 'early' end, null::integer, null::jsonb, null::boolean;
  end if;
end;
$$;
-- After sign-in: the finished rounds under a guest key (7 days at most) become the Customer's, once (the key is
-- cleared), keeping the time they were played. Open ones are dropped. Returns how many moved, and the best.
create or replace function public.star_catch_claim(p_customer_id uuid, p_guest_key_hash text)
returns table (moved integer, score integer, stats jsonb)
language plpgsql volatile security definer set search_path = public as $$
begin
  if p_customer_id is null or p_guest_key_hash is null then
    return query select 0, null::integer, null::jsonb; return;
  end if;
  delete from star_catch_runs where guest_key_hash = p_guest_key_hash and status = 'open';
  return query
  with m as (
    update star_catch_runs u
       set customer_id = p_customer_id, guest_key_hash = null, claimed_at = now(),
           eligible = u.eligible and not exists (select 1 from star_catch_blocks b where b.customer_id = p_customer_id)
     where u.guest_key_hash = p_guest_key_hash and u.status = 'finished' and u.finished_at > now() - interval '7 days'
    returning u.score, u.stats, u.finished_at)
  select count(*)::integer, (array_agg(m.score order by m.score desc, m.finished_at))[1],
         (array_agg(m.stats order by m.score desc, m.finished_at))[1] from m;
end;
$$;
-- Each named Customer's best eligible round, for all time or since Monday 00:00 in Singapore. Equal scores: earlier finish.
create or replace function public.star_catch_bests(p_week boolean, p_sim_versions integer[])
returns table (customer_id uuid, run_id uuid, score integer, finished_at timestamptz, name text)
language sql stable security definer set search_path = public as $$
  select distinct on (r.customer_id) r.customer_id, r.id, r.score, r.finished_at,
         star_catch_display_name(c.first_name, c.last_name)
    from star_catch_runs r join customers c on c.id = r.customer_id
   where r.status = 'finished' and r.eligible and r.sim_version = any (p_sim_versions)
     and star_catch_display_name(c.first_name, c.last_name) is not null
     and (not coalesce(p_week, false)
          or r.finished_at >= date_trunc('week', now() at time zone 'Asia/Singapore') at time zone 'Asia/Singapore')
     and not exists (select 1 from star_catch_blocks b where b.customer_id = r.customer_id)
   order by r.customer_id, r.score desc, r.finished_at, r.id;
$$;
-- The board: the top p_limit (20 unless told, 100 at most), the viewer's own row wherever it stands, and the row above it.
create or replace function public.star_catch_board(p_customer_id uuid, p_week boolean, p_limit integer, p_sim_versions integer[])
returns table (rank bigint, name text, score integer, is_viewer boolean, players bigint)
language sql stable security definer set search_path = public as $$
  with ranked as (
    select b.*, row_number() over (order by b.score desc, b.finished_at, b.run_id) as rank, count(*) over () as players
      from star_catch_bests(p_week, p_sim_versions) b)
  select k.rank, k.name, k.score, k.customer_id = p_customer_id is true, k.players
    from ranked k
   where k.rank <= least(greatest(coalesce(p_limit, 20), 1), 100) or k.customer_id = p_customer_id
      or k.rank = (select v.rank - 1 from ranked v where v.customer_id = p_customer_id)
   order by k.rank;
$$;
-- Where a score finished now would stand: what a guest is shown.
create or replace function public.star_catch_place(p_score integer, p_week boolean, p_sim_versions integer[])
returns bigint language sql stable security definer set search_path = public as $$
  select 1 + count(*) from star_catch_bests(p_week, p_sim_versions) b where b.score >= p_score;
$$;
-- The player's own best (every finished round of theirs, ranked or not) and the name they are shown by.
create or replace function public.star_catch_viewer(p_customer_id uuid, p_guest_key_hash text, p_sim_versions integer[])
returns table (best integer, shown_as text)
language sql stable security definer set search_path = public as $$
  select (select max(r.score) from star_catch_runs r
           where r.status = 'finished' and r.sim_version = any (p_sim_versions)
             and (r.customer_id = p_customer_id or r.guest_key_hash = p_guest_key_hash)),
         (select star_catch_display_name(c.first_name, c.last_name) from customers c where c.id = p_customer_id);
$$;
-- The name step: fills first_name and last_name only where the account has no usable one. Returns the shown name.
create or replace function public.star_catch_set_name(p_customer_id uuid, p_first text, p_last text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_name text;
begin
  if char_length(btrim(coalesce(p_first, ''))) not between 1 and 30 or char_length(btrim(coalesce(p_last, ''))) not between 1 and 30 then
    raise exception 'A name is 1 to 30 characters' using errcode = 'invalid_parameter_value';
  end if;
  update customers c
     set first_name = case when star_catch_display_name(c.first_name, null) is null then btrim(p_first) else c.first_name end,
         last_name = case when star_catch_display_name(c.last_name, null) is null then btrim(p_last) else c.last_name end
   where c.id = p_customer_id
  returning star_catch_display_name(c.first_name, c.last_name) into v_name;
  return v_name;
end;
$$;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'star\_catch\_%'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
```

## 6. Guest claim

`claimStarCatchRuns` is called when the page loads signed in with a valid `mp_sc_guest` cookie (the page passes `claimStars =
Boolean(user) && cookie present`, reading no table for it); with `?stars=1` the store shows it as `05`'s `claiming` phase.
1. Not signed in → `signed_out`. No valid cookie → `nothing`.
2. `star_catch_claim(customerId, hash)`: every **finished** run under that key that finished within **7 days** moves to the
   Customer in one `UPDATE` that also clears the hash, so a run is claimed once. `finished_at` is kept, so an old run cannot
   be dropped into a later week. Open runs under the key are deleted.
3. Nothing is merged or overwritten. If the Customer already has a better run, the moved ones are simply not their best
   (`best.isNew` false). A flagged run stays flagged; a blocked Customer's runs stay unranked.
4. `claimed` carries `Placed` for the best moved run (from its stored `stats`), so the store can show `name` or `result` C3.
5. On any reply but `unavailable` the cookie is deleted (the next guest round gets a new key); on `unavailable` it is kept
   and the next page load tries again.

Limit to state in copy: the cookie lives in one browser. Signing in on another device, or after clearing cookies, does not
bring the guest round along.

## 7. SQL test plan

`scripts/check-star-catch-sql.sh` (port 5601, the shape of `check-explore-points-sql.sh`): `fixture.sql` (the three roles with
Supabase's default grants on tables and functions, `site_settings`, `customers(id, email, first_name, last_name)`), the
migration twice with `-1`, then `supabase/tests/star-catch/assert-*.sql`, each rolled back. It joins the `sql` job and its
path filter in `.github/workflows/ci.yml`; `scripts/check-rls-open-policies-sql.sh` must still pass with the migration in.
- `assert-runs.sql`: start gives a seed in `0..4294967295` and an open row; a fourth open round is `busy`; `off` unless the
  switch is `true`; two owners or none raises. Finish is `early` when the last tap is past elapsed + tolerance; `gone` for
  another Customer, another guest hash and no owner (`star_catch_run` gives them no row); `finished` once; `replayed` with
  the stored score for the same digest; `gone`, row unchanged, for another digest; `expired` past `deadline_at`; `eligible`
  false for non-zero flags or a blocked Customer. The constraints refuse a half-finished row and a row with two owners.
  The stored digest equals the SQL digest of `taps`. In the script, six `psql` finishes of one run at once with three
  digests give one `finished`, the rest `replayed` or `gone`.
- `assert-board.sql`: best per Customer; a later worse run changes nothing; equal scores rank by earlier finish; the week
  starts Monday 00:00 Singapore (Sunday 23:59:59 +08 out, Monday 00:00:00 in); another sim version, an ineligible run, a
  blocked Customer and one with no usable first name are absent; the viewer's row and the row above it come back beyond
  `p_limit`; `players` counts everyone ranked; `star_catch_place` puts an equal score after its holder; `star_catch_viewer`
  gives the best of a guest, of a nameless Customer and of a flagged run. Names: `'  Ivan  '`, `'yeo'` → `Ivan Y.`; null,
  blank or email first name → null; no last name → no initial; 40 characters → 19 at most; `伟明`, `陈` → `伟明 陈.`; a newline →
  a space. `star_catch_set_name` fills an empty or email name, leaves a real one, refuses 0 or 31 characters.
- `assert-claim.sql`: finished guest runs move with `finished_at` unchanged and the hash cleared, and the best one comes
  back; open ones go; a second claim and a claim with another hash move nothing; a run older than 7 days stays.
- `assert-retention.sql`: the sweep deletes dead open runs a day old, guest runs 7 days old and Customer runs 35 days old
  that are flagged or beaten, and keeps the best. Deleting a Customer deletes their runs and block.
- `assert-privileges.sql`: RLS on and no policy on both tables; anon and authenticated hold no table privilege, `select`
  included; no `star_catch_%` function is executable by `public`, anon or authenticated, all eleven by `service_role`.

## 8. The client store

`createStarCatchStore(deps)` in `store.ts`: no React, no three.js, no clock or timer of its own. `deps` = `{ actions: { start,
finish, claim, name, board }, now(): number /* performance.now */, epoch(): number, setTimer, clearTimer, storage: Storage |
null, onOnline(cb) }`, so tests drive it with a fake clock and fake actions. Phases and transitions are `05` section 1's
table (the frame's nine plus its `claiming` and `name`); this is what each holds and the mechanics `05` leaves to engineering.
```ts
type Hud = { stardust: number; combo: number; mult: number; rushUntil: number; secondsLeft: number; best: number | null;
  rainbows: ("waiting" | "live" | "caught" | "escaped")[] };
type BoardData = Extract<Awaited<ReturnType<typeof readStarCatchBoard>>, { state: "ok" }>;
export type StarCatchSnapshot =
  | { phase: "hidden" } | { phase: "invited"; best: number | null } | { phase: "howto" }
  | { phase: "starting"; step: "request" | "ready"; field: FieldId }
  | { phase: "playing"; field: FieldId; hud: Hud }
  | { phase: "finishing"; local: RunResult } | { phase: "claiming" }
  | { phase: "name"; placed: Placed; saving: boolean; failed: "invalid" | "failed" | null }
  | { phase: "result"; placed: Placed; from: "round" | "claim" }
  | { phase: "board"; range: "week" | "all"; board: BoardData | "loading" | "failed"; back: "invited" | "result" }
  | { phase: "error"; kind: "start" | "rest" | "off" | "stale" | "save" | "gone" | "refused" | "claim"; local: RunResult | null };
export interface StarCatchStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): StarCatchSnapshot;                 // the same object until something changes
  getServerSnapshot(): StarCatchSnapshot;           // { phase: "hidden" }
  open(): void; showHowTo(): void; closeHowTo(): void; close(): void; leave(): void;
  start(rect: ViewRect): void; setRect(rect: ViewRect): void; retry(): void;
  pointerDown(clientX: number, clientY: number, timeStamp: number): SimEvent | null;   // the catch, near or empty, for the scene
  frame(): { t: number; round: Round; events: SimEvent[] } | null;   // for the scene's rAF: fractional ms, events since the last call
  openBoard(range: "week" | "all"): void; closeBoard(): void; claim(): void; saveName(first: string, last: string): void; skipName(): void;
}
```
- The HUD reads `getSnapshot()` through `useSyncExternalStore`; while `playing` the snapshot is replaced only on a sim event
  or when `secondsLeft` changes, never per frame. The scene reads `frame()` and never the snapshot.
- `open()` also calls `readStarCatchBoard({ range: "all" })` once for `invited.best`; a failure leaves it null.
- **Start.** `starting: request` until the reply. `started` → `createRound`, `starting: ready` for 1,000 ms, then `t0 = now()`
  and `playing`, with a timer for `t0 + durationMs + 50`. A throw, `unavailable` or no reply in 8,000 ms → `error: start`
  (a late reply is ignored; that run expires). `busy` → `error: rest`; `off` → `error: off`; `stale` → `error: stale`
  (its button reloads the page); `rejected` → `error: start`. `close()` during `starting` cancels the same way.
- **No pause.** `t` is `now() - t0`. A hidden tab stops `frame()` but not the clock; the timer ends the round and sends the
  finish even if the tab never returns to the front. `leave()` drops the round: nothing is sent, the run expires.
- **Tap time.** `pointerDown` uses `timeStamp - t0`, or `now() - t0` when `|timeStamp - now()| > 1,000` (an old Safari reports
  epoch time), then the rule of section 1. Outside the field, or refused by `tap()`: null, nothing recorded.
- **Finish.** At `durationMs`: `end(round)`, then `storage` (sessionStorage) gets `mp.star-catch.pending` = `{ v: SIM_VERSION,
  runId, taps, local, endedAt: epoch() }`, then `finishing` and the first call. A throw or `unavailable` is retried after
  1,000, 2,000 and 4,000 ms (an `online` event cuts the wait short). `done` → `name` when `needsName`, else `result`;
  `rejected` → `error: refused`; `expired` → `error: gone`; `stale` → `error: stale`. No `done` 10,000 ms after the round
  ended → `error: save` (`local` kept on screen). `retry()` there runs the same again, until `endedAt + 120,000`, then
  `error: gone`. A `done` that arrives late, in `error: save`, is accepted. The pending entry is removed on `done`,
  `rejected`, `expired` and `stale`; a store created with one younger than 120 s opens in `finishing` and resumes.
- **One finish at a time.** Next runs a page's server actions one after another, so a new call queues behind a stalled
  one. Retrying is safe because finish is idempotent on the digest: whichever call lands first decides, the rest replay it.
- **Verdict check.** If `done.result.total !== local.total`, log `[star-catch] verdict mismatch` and show the server's.
- **Name.** `saveName` → `saving`; `saved` → `result` with `shownAs`, `week` and `onBoard` updated; `invalid` or a failure →
  `failed` set, still in `name`. `skipName()` → `result` with `onBoard` false.

## 9. Failure behaviour

- The page render adds no database read: only `stars === "1"` and whether the cookie exists. A missing migration or an
  unreachable database cannot break `/explore`; the sheep strolls and can be tapped as before.
- Every action catches everything and returns `unavailable`: a missing function (PostgREST `PGRST202`), a missing table, a
  timeout, `supabaseAdmin()` or `linkCustomerToAuthUser` throwing. One `console.error("[star-catch] ...")` per failure; no
  stack and no SQL text reaches the client. `rateLimitExceeded` already falls back to per-instance counting.
- Start → `error: start` ("The round could not start."); no round starts and the sky eases back. Database lost mid-round:
  the round plays on, then `error: save` and its two minutes. Board → `board: "failed"` (`error.board`); the result works
  without `week`. Claim → `error: claim`, cookie kept, tried again on the next load. Name → `name.failed`.
- The store's methods never throw: a call that is not valid in the current phase is ignored.

**For `05`:** two error stages need copy, `stale` ("The round could not start." / "This page is out of date. Try again to load the latest.", where Try again reloads the page) and `off` (the game is switched
off: "The stars are not out right now." / "Come back a little later.", no button). `onBoard` cannot say that a run was flagged. With `hitLagsMs: [0]` a rainbow moves 20
px in 50 ms of display latency against a 30 px radius; if device tests show taps landing behind it, `[0, 16, 32]` is the
one-line fix (a `SIM_VERSION` bump).
**Open question:** `05` asks whether a Customer may hide from the board. If yes, it is one more column on
`star_catch_blocks` (`by`: `staff` or `self`) and one action; nothing else changes.
**Open question:** a name typed at the name step is public at once. The lever here is a Staff block after the fact; holding
names for review first needs an Admin Panel queue, which is not in this slice.
