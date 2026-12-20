# Star catch: game engineering

Simulation, protocol, data model and abuse limits, inside `00-frame.md`. Scoring values come from `02`'s rules table; the
numbers in `RULES` are a baseline of the right shape. Everything here was run before it was written: a scratch sim (20,000
seeds, 33 M positions against BigInt, 3,000 property cases) and, on Postgres 16, the migration twice, the assertions of
section 7 and six concurrent finishes of one run, which gave exactly one `finished`.

## 1. The simulation module `lib/star-catch/`

**Core** (deterministic, shared by client and server): `rules.ts` (`StarKind`, `KINDS`, `KindRules`, `Rules`, `RULES`),
`prng.ts` (`Rng`, `rng`), `field.ts` (`FieldId`, `FIELDS = { wide: { w: 1600, h: 900 }, tall: { w: 900, h: 1600 } }`,
`isFieldId`), `schedule.ts` (`Star`, `buildStars`), `path.ts` (`starX`, `starY`), `round.ts` (`Round`, `SimEvent`, `Result`,
`createRound`, `advance`, `tapAllowed`, `tap`, `end`, `replay`). **View** (floats allowed, never called by core): `view.ts`
(`ViewRect`, `fitField`, `fieldToView`, `viewToField`, `starPosF`). **Other:** `version.ts` (`SIM_VERSION = 1`,
`BOARD_VERSIONS = [1]`, `SIM_SOURCE_SHA256`), `plausible.ts` (`plausibilityFlags`; imported by the action only, so not in the
bundle), `server.ts` (cookie, RPC wrappers, protocol constants), `store.ts` (section 8), `determinism.check.ts`, `__tests__/`.

```ts
export type StarKind = "star" | "gold" | "rainbow";
export const KINDS: readonly StarKind[] = ["star", "gold", "rainbow"];
export interface KindRules { value: number; radius: Record<FieldId, number>; lifeMs: readonly [number, number];
  rank: number; escapeBreaksCombo: boolean; cueMs: number }       // cueMs: a visible warning before spawn, if 02 adds one
export interface Rules {
  durationMs: number; maxTaps: number; minTapGapMs: number; tapMargin: number; hitLagsMs: readonly number[];
  kinds: Record<StarKind, KindRules>;
  combo: { every: number; stepX10: number; capX10: number };      // multiplier in tenths
  fever: { ms: number; x10: number };                             // after a rainbow catch; ms 0 = off
  spawn: { segments: readonly { fromMs: number; gapMs: readonly [number, number] }[]; lastMs: number;
    edgePad: number; drift: number; gold: { count: readonly [number, number]; fromMs: number };
    rainbow: { count: readonly [number, number]; windowMs: readonly [number, number]; slotGuardMs: number } };
}
```
Baseline used for every measurement here (the final `RULES` is `02`'s): 60,000 ms; 600 taps at most, 50 ms apart, margin 40;
`hitLagsMs` `[0, 16, 32, 48]`; star, gold, rainbow: rank 1, 2, 3; value 10, 50, 250; radius 62, 46, 36; life 4,200 to 5,200, 2,600 to
3,200, 1,050 to 1,150 ms; only a rainbow escape breaks the combo; combo +0.5 per 5 catches up to 3.0; fever 5,000 ms at 2.0;
spawn gaps 900 to 1,300 ms from 600 ms, 650 to 950 from 15,000, 450 to 700 from 35,000, 320 to 520 from 52,000, none after
57,500; `edgePad` 80; `drift` 160; 4 to 6 gold from 5,000 ms; 2 to 4 rainbow in 9,000 to 56,000 with `slotGuardMs` 2,500.
Over 20,000 seeds that gives 77 to 89 stars a round (mean 82.7; 13, 20, 24, 26 per quarter), rainbows at least 1.5 s apart,
the last one gone by 54.7 s.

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

**Spawn schedule** `buildStars(rules, seed, field): Star[]`, with `w, h = FIELDS[field]`, `r` the kind's radius for the field
and `range(pair)` short for `range(pair[0], pair[1])`. Draws happen in exactly this order:
1. Stream 1, times: `t = segments[0].fromMs; seg = 0`. Loop: while the next segment's `fromMs <= t`, `seg += 1`;
   `t += range(segments[seg].gapMs)`; stop when `t > lastMs`, else push `t`.
2. Stream 2, gold: `pool` = indexes of times `>= gold.fromMs`; `g = min(pool.length, range(gold.count))`; for `i < g`:
   `j = i + below(pool.length - i)`, swap `pool[i]` and `pool[j]`, mark time `pool[i]` gold. The rest are `star`.
3. Stream 3, for each time in order: `x0 = range(edgePad, w - edgePad)`; `x2 = clamp(x0 + range(-drift, drift), edgePad,
   w - edgePad)`; `life = range(lifeMs)`. A line from `(x0, -r)` to `(x2, h + r)`.
4. Stream 4, rainbow: `n = range(rainbow.count)`; `slot = floor((windowMs[1] - windowMs[0]) / n)`; for `i < n`:
   `spawn = windowMs[0] + i * slot + below(slot - slotGuardMs)`; `fromLeft = below(2) === 0`; `y0 = range(floor(h / 20),
   floor(7 * h / 20))`; `y2 = range(floor(7 * h / 20), floor(3 * h / 4))`; `x1 = range(floor(w / 3), floor(2 * w / 3))`;
   `y1 = range(-floor(h / 5), floor(h / 4))`; `life = range(lifeMs)`. A curve with `P0 = (fromLeft ? -r : w + r, y0)`,
   `P1 = (x1, y1)`, `P2 = (fromLeft ? w + r : -r, y2)`.
5. Sort by `(spawnMs, generation order)` with an explicit comparator; `index` is the position. `Star = { index, kind, spawnMs,
   lifeMs, endMs = spawnMs + lifeMs, radius, curve, x0, y0, x1, y1, x2, y2 }`, all integers.

**Kinematics.** `e` is integer ms since spawn, `0 <= e < L` (`L = lifeMs`), `u = L - e`. Line: `x = floor((u*x0 + e*x2) / L)`.
Curve: `x = floor((u*u*x0 + 2*u*e*x1 + e*e*x2) / (L*L))`. `y` alike.
- Bit-identical by construction: every operand is an integer and every product and sum is below 2^53 (the largest,
  `L² * |coord|`, is under 2e11), so `+ - *` are exact. For integers `|a| < 2^53`, `b > 0`, the double `a / b` is within
  `2^-53 * |a / b|` of the true quotient, which is at least `1/b` from the next integer unless it is one, so
  `Math.floor(a / b)` is the true floor on every engine. Positions are integers.
- No trig: paths are polynomials in `e`, hit tests compare squared distances, nothing in the sim rotates.
- The renderer draws with `starPosF(star, eFloat)`: the same polynomial at a fractional `e`, without the floor. `round.ts`
  never calls it, so interpolation between ticks cannot touch a score. A trail's direction is the derivative
  `2u(P1 - P0) + 2e(P2 - P1)`; normalising it (sqrt, atan2) is scene code, outside this folder.
- Constraint on the scene: stars are drawn in a screen-space layer at exactly `fieldToView(starPosF(...))`, not on a plane
  that camera parallax can move, or what the player sees is not what is scored.

**Field to viewport** (`view.ts`; the scene supplies `rect`, the sky rectangle, in CSS px): `s = min(rect.width / w,
rect.height / h)`; `ox = rect.left + (rect.width - w*s) / 2`; `oy = rect.top + (rect.height - h*s) / 2`. `fieldToView(x, y) =
(ox + x*s, oy + y*s)`. `viewToField`: `x = Math.floor((clientX - ox) / s + 0.5)`, `y` alike (round half up). The field is
`wide` when `rect.width >= rect.height` at `start`, else `tall`, and is fixed for the run: a resize or rotation only
recomputes the fit. Floats exist only here; the tap list is integers.

**The reducer** (`round.ts`). `taps` is flat: `[t0, x0, y0, t1, x1, y1, ...]`.
```ts
export type SimEvent =
  | { type: "catch"; t: number; tap: number; star: number; kind: StarKind; points: number; combo: number; multX10: number; fever: boolean; d2: number }
  | { type: "miss"; t: number; tap: number }
  | { type: "escape"; t: number; star: number; kind: StarKind; brokeCombo: boolean };
export interface Result { score: number; catches: Record<StarKind, number>; escapes: Record<StarKind, number>;
  misses: number; bestCombo: number; taps: number; rainbowSeen: number; rainbowCaught: number }
export function createRound(rules: Rules, seed: number, field: FieldId): Round;
export function advance(round: Round, t: number): void;                        // escapes with endMs <= t
export function tapAllowed(round: Round, t: number, x: number, y: number): boolean;
export function tap(round: Round, t: number, x: number, y: number): boolean;   // false: not a tap, state untouched
export function end(round: Round): Result;                                     // advance(durationMs), then freeze
export function replay(rules: Rules, seed: number, field: FieldId, taps: readonly number[]):
  { result: Result; events: SimEvent[]; round: Round } | null;                 // null: some tap was not allowed
```
- `replay` is `createRound`, `tap` per triple, `end`: the server's verdict runs the functions the client ran live.
- `tapAllowed`: round not ended; `round.taps < maxTaps`; `0 <= t < durationMs`; `t >= round.now`; `t - lastTapMs >=
  minTapGapMs` (`lastTapMs` starts at `-minTapGapMs`); `-tapMargin <= x <= w + tapMargin`, `y` alike.
- `advance(t)`: stars in `(endMs, index)` order; each uncaught one with `endMs <= min(t, durationMs)` emits `escape` and, if
  its kind has `escapeBreaksCombo`, zeroes `combo`. A star is alive for `spawnMs <= t < endMs`. Stars still alive at
  `durationMs` are neither caught nor escaped.
- `tap`: `advance(t)`, then for each alive, uncaught star `d2` = the least squared distance from `(x, y)` to its position at
  `e = t - lag - spawnMs` over the `lag` in `hitLagsMs` with `e >= 0`; in reach when `d2 <= radius²`. (The lags forgive
  display latency: the player taps where the star was drawn up to three frames ago.) The winner is the highest `rank`, then
  the smallest `d2`, then the lowest `index`. One tap catches at most one star, and `caught[index]` is set, so no star is
  caught twice. Nothing in reach: `miss`, `combo = 0`.
- Catch: `combo += 1`; `multX10 = min(capX10, 10 + stepX10 * floor(combo / every))`; `fever = t < feverUntil`; `points =
  floor(value * multX10 * (fever ? fever.x10 : 10) / 100)`; a rainbow catch then sets `feverUntil = t + fever.ms`.
- Live: each frame the store calls `advance(round, floor(now - t0))`; a tap is recorded at `t = max(floor(timeStamp - t0),
  round.now)`, and only when `tap()` returns true. The clamp keeps the two sides equal: the client never applies an escape
  and then records a tap dated before it.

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
- `async`, `await`, generators, `for...in`, `new`, `class`, `try`, `delete`, regex literals, tagged templates;
- `.sort(` without exactly one comparator, `.toFixed`, `.toPrecision`, `.toLocaleString`, `.localeCompare`, `.toString(`;
- an import that is not `./` to another core file; `export default`; a top-level `let` or `var`.

`view.ts` has the same bans less the `/` and integer-literal rules. The check also asserts from `RULES` that `maxLifeMs² *
maxAbsCoord * 4 < 2^53` and that every `below(n)` has `n <= 2^20`; that the SHA-256 of the core files' text equals
`SIM_SOURCE_SHA256` (the failure says: bump `SIM_VERSION` unless no result can change); and it runs its own bad and good
snippets first, as `scripts/migration-data-change.check.ts` does.

**Golden vectors.** `__tests__/golden.test.ts` reads `__tests__/golden.json` (`{ sim, cases: [{ name, seed, field, taps,
scheduleSha256, result, eventsSha256 }] }`) and fails if `sim !== SIM_VERSION` or a case differs. Cases: seeds `0` and
`4294967295` with no taps, both fields; seed `20261220`, both fields, a tap on each star's centre 200 ms after it spawns; 600
taps 50 ms apart that all miss; rainbow catches only (fever); taps at `endMs - 1` (catch), `endMs` (miss) and `spawnMs` (lags
clipped); a gold star beating a nearer common one; one run recorded on a real phone. Plus the PRNG vectors.

**Properties.** `__tests__/property.test.ts` (`fast-check`, 2,000 runs each): (a) live equals batch: random steps, each a tap
or an `advance` at a non-decreasing time, some taps aimed at a live star; replaying the taps the live round accepted gives
the same `Result` and `events`; (b) `starX`/`starY` equal BigInt floor division; (c) `score` is the sum of catch `points`;
(d) a tap `tapAllowed` refuses changes nothing; (e) `buildStars` stays inside the bounds the check asserts.

## 3. The protocol

Server actions in `app/[lang]/explore/star-catch-actions.ts`. Each body is one `try`; its `catch` logs `[star-catch] <action>
failed: <message>` and returns `{ state: "unavailable" }`. Nothing is thrown to the client.
- **Constants** (`server.ts`): `DEADLINE_MS = 128000` (60,000 round + 8,000 for the start reply and countdown + 60,000 finish
  grace), `TAP_TOLERANCE_MS = 250`, `BOARD_LIMIT = 20`, `GUEST_COOKIE = "mp_sc_guest"`.
- **Guest key:** `randomBytes(32).toString("base64url")` (43 characters), set by `startStarCatch` only once the run row
  exists: `httpOnly`, `secure` in production, `sameSite: "lax"`, `path: "/"`, `maxAge` 30 days. The database holds only its
  SHA-256 hex. A cookie that does not match `^[A-Za-z0-9_-]{43}$` is treated as absent.
- **Owner:** when `getAuthUser()` returns a user, `customerId = (await getCurrentCustomerId()) ?? (await
  linkCustomerToAuthUser(user, { locale })).id` (as `claimExplorePoints`), else null. `guestHash` = hash of a valid cookie, else null.
- **Rate limits** (`rateLimitExceeded`; the IP from `await headers()`: add `ipFromHeaders(h: Headers)` to `lib/rate-limit.ts`
  and have `clientIp` call it). Start: 40 per 10 min per IP, 12 per 10 min and 200 per day per owner (Customer id, or `g:` +
  guest hash). Finish: 80 per 10 min per IP. Board: 30 per min per IP. Claim: 20 per 10 min per IP.

```ts
type Stats = { star: number; gold: number; rainbow: number; rainbowSeen: number; misses: number; bestCombo: number; taps: number };
type RunResult = { score: number } & Stats;
type Standing = { rank: number; score: number } | null;           // the viewer's best, where it is ranked
type Places = { week: Standing; all: Standing };
startStarCatch(input: { field: FieldId; sim: number; lang: string }): Promise<
  | { state: "started"; runId: string; seed: number; field: FieldId; durationMs: number; guest: boolean }
  | { state: "stale" } | { state: "busy" } | { state: "off" } | { state: "rejected" } | { state: "unavailable" }>
finishStarCatch(input: { runId: string; taps: number[] }): Promise<
  | { state: "done"; result: RunResult; guest: boolean; places: Places | null; wouldRank: { week: number; all: number } | null }
  | { state: "rejected" } | { state: "expired" } | { state: "stale" } | { state: "unavailable" }>
claimStarCatchRuns(input: { lang: string }): Promise<
  | { state: "claimed"; moved: number; places: Places } | { state: "nothing" } | { state: "signed_out" } | { state: "unavailable" }>
readStarCatchBoard(input: { range: "week" | "all" }): Promise<
  | { state: "ok"; range: "week" | "all"; rows: { rank: number; name: string; score: number; you: boolean }[];
      you: Standing; players: number; resetsAt: string }
  | { state: "unavailable" }>
```
**`startStarCatch`, in order:** (1) `isFieldId(field)` and `Number.isInteger(sim)`, else `rejected`. (2) `sim !== SIM_VERSION`
→ `stale`. (3) Owner: the Customer, else the cookie's hash, else a new key. (4) A start limit hit → `busy`. (5)
`star_catch_start(customerId, guestHash, field, SIM_VERSION, DEADLINE_MS)`; its `off` and `busy` pass through. (6) Set the
cookie if the key is new; return `started`. The database draws the seed and stamps `started_at`.

**`finishStarCatch`, in order.** `rejected` is deliberately one state for every reason:
1. `runId` matches the UUID pattern; `taps` is an array with `length % 3 === 0`, `length <= 3 * maxTaps`, every element
   `Number.isInteger` → else `rejected`. Body cap: Next's 1 MB server-action limit is left as it is; after this step the
   canonical JSON is at most 9,601 bytes.
2. Finish limit hit → `unavailable` (the client retries).
3. No Customer and no valid cookie → `rejected`.
4. `star_catch_run(runId, customerId, guestHash)` returns no row (unknown id, or someone else's) → `rejected`.
5. Row already `finished`: `sha256(canonical) === taps_sha256` → `done` with the stored result (an idempotent retry), else `rejected`.
6. `row.sim_version !== SIM_VERSION` → `stale`.
7. `row.expired` → `expired`.
8. The last tap's ms `> row.elapsed_ms + TAP_TOLERANCE_MS` → `rejected`.
9. `replay(RULES, row.seed, row.field, taps) === null` (order, 50 ms spacing, time range, margin, count) → `rejected`.
10. `flags = plausibilityFlags(round, taps)` (section 4); no reply reveals them.
11. `star_catch_finish(...)` with the flat array, its digest, the last tap ms, the tolerance, the score, `Stats` and `flags`.
    It repeats 7 and 8 on the database clock inside the single `UPDATE ... WHERE status = 'open'`. `finished` or `replayed`
    → `done`; `gone` or `early` → `rejected`; `expired` → `expired`.
12. `places` for a Customer (two `star_catch_board` reads) or `wouldRank` for a guest (two `star_catch_place` reads). If
    these fail the reply is still `done`, with `null`.

`canonical` is `"[" + taps.join(",") + "]"`; the digest is its SHA-256 in hex. For every finished row,
`encode(sha256(convert_to(replace(taps::text, ' ', ''), 'UTF8')), 'hex') = taps_sha256`.
- **Clock.** The client's `t0` is always later than `started_at` (reply travel plus countdown), so an honest tap is never
  ahead of server elapsed; 250 ms covers timer drift. A tap list cannot run ahead of real time: a full round costs at least
  60 s of wall clock. No finish after `deadline_at`. An abandoned run stays `open`, counts towards its owner's three open
  rounds until its deadline, and is deleted a day later.
- **Two finishes at once.** The second `UPDATE` waits on the row lock, then matches nothing; the function reads the row and
  answers `replayed` (same digest) or `gone`.
- **Stored** per run: owner (Customer id or guest hash), seed, field, sim version, `started_at`, `deadline_at`,
  `finished_at`, taps (jsonb flat array), digest, score, stats, `flags`, `eligible`, `claimed_at`. **Not stored:** IP, user
  agent, the name (read from `customers` when the board is read, so a rename or deletion shows at once). `rate_limit_hits`
  holds the IP for at most a day, as for every limited route. **Kept:** open runs until a day past their deadline; guest
  runs 30 days; a Customer's runs 35 days, then only their best eligible run per sim version (`star_catch_sweep`).
  `mp_sc_guest` goes on the privacy policy's cookie list.
- **Cookie side effect.** Setting or deleting a cookie in an action makes Next re-render the page payload with the reply;
  `ExploreExperience` already treats its props as initial values, and the game's state lives in the store.

## 4. Threat model

**Plausibility flags** (`plausible.ts`; each marks only what no person does). A flagged run is stored, scored and shown to
its player as normal, with `eligible = false`: it is never ranked, and no reply says so.
- `1` dead centre: at least 15 catches, at least 80% of them with `d2 <= 9` (within 3 units, about 1 to 3 px).
- `2` instant: at least 5 catches with `t - (spawnMs - cueMs) < 120` whose tap has no earlier tap from the last 400 ms within
  250 units (the pointer reached a new place faster than sight allows).
- `4` metronome: at least 40 taps with at most 3 distinct gaps between consecutive taps.

Run on 2,000 synthetic rounds each: centre-tapping and instant bots are always flagged; human-like players (aim error 4 to
25 units, reaction from 300 ms, one spamming the top edge) never are. **A bot that adds 10 units of aim noise and waits 250
to 450 ms is not flagged and scores within 1% of perfect.**

| Attack | Verdict | How |
|---|---|---|
| Post a made-up score | Stopped | No action accepts a score; it is the replay of the stored seed and the taps. |
| Replay a good run's taps | Stopped | Taps only score against their own run's seed; on another seed they are misses. |
| Finish the same run twice | Stopped | One `UPDATE ... WHERE status = 'open'`; the same taps get the stored result back, others `rejected`. |
| Finish someone else's run | Stopped | The row must match the caller's Customer id or guest hash; knowing a run id is not enough. |
| Bigger hit radius or slower stars in the client | Stopped | The server replays with its own rules; an edited client only disagrees with the verdict. |
| Slow the clock, pause the tab | Bounded | Pausing loses time. Slow motion is capped near 2x by `deadline_at`; tighter needs taps streamed mid-round. |
| Compute a perfect tap list from the seed | **Not stopped** | Bounded by 60 s of real time per run, start limits, three open rounds, the flags, `star_catch_blocks`. |
| Bot in a real browser | **Not stopped** | As above. The main control: stardust buys nothing, so the only prize is a name on a list. |
| Many accounts on the board | Bounded | One row per Customer, each needing a confirmed email and a real 60 s; per-IP start limit; blocks. |
| Start until the seed is lucky | Bounded | 12 starts per 10 min. The best possible score varies by seed (open question below). |
| Flood `start` | Bounded | Per-IP and per-owner limits, three open rounds per owner, about 200 bytes a row, the sweep. |
| Supabase client in the browser | Stopped | RLS on, no policy, no grant to anon or authenticated, functions for `service_role` only. |
| Name spoofing | Stopped, bounded | No action accepts a name. An account name is cut to 16 characters and an initial, never an email, plain text; blocks. |
| A later, worse run lowers the best | Stopped | Runs are append-only, the board is the best per Customer by query, nothing rewrites a finished result. |
| Stale client after a rules change | Stopped | `sim` is checked at start and the row's version at finish: `stale`, and the page asks for a reload. |
| One guest run claimed by two accounts | Stopped | The claim clears the guest hash in the same `UPDATE`. |

## 5. Data model

`supabase/migrations/20261221100000_star_catch.sql`. The board is a query, not a best-score table: one source of truth,
nothing to drift, and `distinct on` over the partial index takes milliseconds below 100,000 finished runs (the sweep keeps it
far lower). Customer deletion in this schema is a plain `delete` with cascades (as in `customer_import_undo`), so `on delete
cascade` removes a deleted Customer's runs and block. Its apply-time statements are `insert`, `create`, `alter`, `revoke` and
`grant` only, so `scripts/migration-data-change.check.ts` needs no first-line declaration (run against it: no finding).
`resetsAt` is computed in the action from the fixed UTC+8 offset. Staff block someone with one `insert` into
`star_catch_blocks` in the SQL editor; no Admin Panel screen in this slice.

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
-- The name on the board: first name (16 characters at most) and last initial. Never an email address.
create or replace function public.star_catch_display_name(p_first text, p_last text)
returns text language sql immutable set search_path = public as $$
  with c as (
    select btrim(regexp_replace(coalesce(p_first, ''), '[[:cntrl:][:space:]]+', ' ', 'g')) as f,
           btrim(regexp_replace(coalesce(p_last, ''), '[[:cntrl:][:space:]]+', ' ', 'g')) as l),
  n as (
    select case when c.f like '%@%' then '' else btrim(left(c.f, 16)) end as f,
           case when c.l like '%@%' then '' else upper(left(c.l, 1)) end as l from c)
  select case when n.f = '' then 'Stargazer' else n.f end || case when n.l = '' then '' else ' ' || n.l || '.' end from n;
$$;
-- Rounds nobody can finish or claim any more, and rounds over 35 days old that are not their Customer's best.
create or replace function public.star_catch_sweep()
returns void language sql volatile security definer set search_path = public as $$
  delete from star_catch_runs where status = 'open' and deadline_at < now() - interval '1 day';
  delete from star_catch_runs where customer_id is null and started_at < now() - interval '30 days';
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
-- After sign-in: the finished rounds held under a guest key become the Customer's, once (the key
-- is cleared), keeping the time they were played. Open ones are dropped. Returns how many moved.
create or replace function public.star_catch_claim(p_customer_id uuid, p_guest_key_hash text)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_moved integer;
begin
  if p_customer_id is null or p_guest_key_hash is null then return 0; end if;
  delete from star_catch_runs where guest_key_hash = p_guest_key_hash and status = 'open';
  update star_catch_runs u
     set customer_id = p_customer_id, guest_key_hash = null, claimed_at = now(),
         eligible = u.eligible and not exists (select 1 from star_catch_blocks b where b.customer_id = p_customer_id)
   where u.guest_key_hash = p_guest_key_hash and u.status = 'finished' and u.finished_at > now() - interval '30 days';
  get diagnostics v_moved = row_count;
  return v_moved;
end;
$$;
-- Each Customer's best eligible round, for all time or since Monday 00:00 in Singapore. Equal scores: earlier finish.
create or replace function public.star_catch_bests(p_week boolean, p_sim_versions integer[])
returns table (customer_id uuid, run_id uuid, score integer, finished_at timestamptz)
language sql stable security definer set search_path = public as $$
  select distinct on (r.customer_id) r.customer_id, r.id, r.score, r.finished_at
    from star_catch_runs r
   where r.status = 'finished' and r.eligible and r.customer_id is not null
     and r.sim_version = any (p_sim_versions)
     and (not coalesce(p_week, false)
          or r.finished_at >= date_trunc('week', now() at time zone 'Asia/Singapore') at time zone 'Asia/Singapore')
     and not exists (select 1 from star_catch_blocks b where b.customer_id = r.customer_id)
   order by r.customer_id, r.score desc, r.finished_at, r.id;
$$;
-- The board: the top p_limit (20 unless told, 100 at most) and the viewer's own row wherever it stands.
create or replace function public.star_catch_board(p_customer_id uuid, p_week boolean, p_limit integer, p_sim_versions integer[])
returns table (rank bigint, name text, score integer, is_viewer boolean, players bigint)
language sql stable security definer set search_path = public as $$
  with ranked as (
    select b.*, row_number() over (order by b.score desc, b.finished_at, b.run_id) as rank, count(*) over () as players
      from star_catch_bests(p_week, p_sim_versions) b)
  select k.rank, star_catch_display_name(c.first_name, c.last_name), k.score, k.customer_id = p_customer_id is true, k.players
    from ranked k join customers c on c.id = k.customer_id
   where k.rank <= least(greatest(coalesce(p_limit, 20), 1), 100) or k.customer_id = p_customer_id
   order by k.rank;
$$;
-- Where a score finished now would stand: what a guest is shown.
create or replace function public.star_catch_place(p_score integer, p_week boolean, p_sim_versions integer[])
returns bigint language sql stable security definer set search_path = public as $$
  select 1 + count(*) from star_catch_bests(p_week, p_sim_versions) b where b.score >= p_score;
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
Boolean(user) && cookie present`, reading no table for it), which covers the return to `/explore?stars=1`.
1. Not signed in → `signed_out`. No valid cookie → `nothing`.
2. `star_catch_claim(customerId, hash)`: every **finished** run under that key that finished within **30 days** moves to the
   Customer in one `UPDATE` that also clears the hash, so a run is claimed once. `finished_at` is kept, so an old run cannot
   be dropped into a later week. Open runs under the key are deleted.
3. Nothing is merged or overwritten. If the Customer already has a better run, the moved ones are simply not their best. A
   flagged run stays flagged; a blocked Customer's runs stay unranked.
4. On any reply but `unavailable` the cookie is deleted (the next guest round gets a new key); on `unavailable` it is kept
   and the next page load tries again.
5. `claimed` carries `places`; with `?stars=1` the store opens `board` on `week` if `places.week` is set, else on `all`.

Limit to state in copy: the cookie lives in one browser. Signing in on another device, or after clearing cookies, does not
bring the guest round along.

## 7. SQL test plan

`scripts/check-star-catch-sql.sh` (port 5601, the shape of `check-explore-points-sql.sh`): `fixture.sql` (the three roles with
Supabase's default grants on tables and functions, `site_settings`, `customers(id, email, first_name, last_name)`), the
migration twice with `-1`, then `supabase/tests/star-catch/assert-*.sql`, each rolled back. It joins the `sql` job and its
path filter in `.github/workflows/ci.yml`.
- `assert-runs.sql`: start gives a seed in `0..4294967295` and an open row; a fourth open round is `busy`; `off` unless the
  switch is `true`; two owners or none raises. Finish is `early` when the last tap is past elapsed + tolerance; `gone` for
  another Customer, another guest hash and no owner (`star_catch_run` gives them no row); `finished` once; `replayed` with
  the stored score for the same digest; `gone`, row unchanged, for another digest; `expired` past `deadline_at`; `eligible`
  false for non-zero flags or a blocked Customer. The constraints refuse a half-finished row and a row with two owners.
  The stored digest equals the SQL digest of `taps`.
- A race step in the script: six `psql` finishes of one run at once, three digests: one `finished`, the rest `replayed` or `gone`.
- `assert-board.sql`: best per Customer; a later worse run changes nothing; equal scores rank by earlier finish; the week
  starts Monday 00:00 Singapore (Sunday 23:59:59 +08 out, Monday 00:00:00 in); another sim version, an ineligible run and a
  blocked Customer are absent; the viewer's row comes back beyond `p_limit`; `players` counts everyone ranked;
  `star_catch_place` puts an equal score after its holder. Names: `'  Ivan  '`, `'yeo'` → `Ivan Y.`; a null or email first
  name → `Stargazer`; no last name → no initial; 40 characters → 19 at most; `伟明`, `陈` → `伟明 陈.`; a newline → a space.
- `assert-claim.sql`: finished guest runs move with `finished_at` unchanged and the hash cleared; open ones go; a second
  claim and a claim with another hash move nothing; a run older than 30 days stays.
- `assert-retention.sql`: the sweep deletes dead open runs a day old, guest runs 30 days old and Customer runs 35 days old
  that are flagged or beaten, and keeps the best. Deleting a Customer deletes their runs.
- `assert-privileges.sql`: RLS on and no policy on both tables; anon and authenticated hold no table privilege, `select`
  included; no `star_catch_%` function is executable by `public`, anon or authenticated, all nine by `service_role`.
  `scripts/check-rls-open-policies-sql.sh` still passes with the migration in place.

## 8. The client store

`createStarCatchStore(deps)` in `store.ts`: no React, no three.js, no clock or timer of its own. `deps` = `{ actions: { start,
finish, claim, board }, now(): number /* performance.now */, epoch(): number, setTimer, clearTimer, storage: Storage | null,
onOnline(cb) }`, so tests drive it with a fake clock and fake actions.
```ts
type Hud = { score: number; combo: number; multX10: number; fever: boolean; secondsLeft: number; rainbowMissed: number };
type BoardData = Extract<Awaited<ReturnType<typeof readStarCatchBoard>>, { state: "ok" }>;
export type StarCatchSnapshot =
  | { phase: "hidden" } | { phase: "invited" } | { phase: "howto" }
  | { phase: "starting"; step: "request" | "countdown"; field: FieldId }
  | { phase: "playing"; field: FieldId; hud: Hud }
  | { phase: "finishing"; local: RunResult; attempt: number; slow: boolean }
  | { phase: "result"; result: RunResult; guest: boolean; places: Places | null; wouldRank: { week: number; all: number } | null }
  | { phase: "board"; range: "week" | "all"; board: BoardData | "loading" | "failed"; back: "invited" | "result" }
  | { phase: "error"; kind: "unavailable" | "busy" | "stale" | "unsaved" | "expired" | "rejected";
      local: RunResult | null; retry: "start" | "finish" | "reload" | null };
export interface StarCatchStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): StarCatchSnapshot;                 // the same object until something changes
  getServerSnapshot(): StarCatchSnapshot;           // { phase: "hidden" }
  open(): void; showHowTo(): void; closeHowTo(): void; dismiss(): void;
  start(rect: ViewRect): void; setRect(rect: ViewRect): void; retry(): void;
  pointerDown(clientX: number, clientY: number, timeStamp: number): SimEvent | null;   // the catch or miss, for the scene
  frame(): { t: number; round: Round; events: SimEvent[] } | null;   // for the scene's rAF: fractional ms, events since the last call
  openBoard(range: "week" | "all"): void; closeBoard(): void; claim(openBoard: boolean): void;
}
```
The HUD reads `getSnapshot()` through `useSyncExternalStore`; while `playing` the snapshot is replaced only on a sim event or
when `secondsLeft` changes, never per frame. The scene reads `frame()` and never the snapshot.

| From | Call or event | To |
|---|---|---|
| `hidden` | `open()` (the sheep, or the visually hidden button) | `invited` |
| `invited` | `showHowTo()`, and back with `closeHowTo()` | `howto` |
| `invited`, `howto`, `result` | `start(rect)` | `starting: request` |
| `starting: request` | `started` | `createRound`, then `starting: countdown` (length from `02`, 3,000 ms at most) |
| `starting: request` | a throw, `unavailable`, or no reply in 5,000 ms | one silent retry after 1,000 ms, then `error: unavailable`, retry `start`. A late reply is ignored; that run expires. |
| `starting: request` | `busy`; `stale`; `off` or `rejected` | `error: busy`, retry `start`; `error: stale`, retry `reload`; `error: unavailable`, retry null |
| `starting: countdown` | the countdown timer | `t0 = now()`, `playing`; a second timer is set for `t0 + durationMs + 50` |
| `playing` | `frame()` or that timer reaches `durationMs` | `end(round)`, the pending entry is saved, `finishing` with attempt 1 |
| `finishing` | `done` | `result` (if `result.score !== local.score`: log `[star-catch] verdict mismatch`, show the server's) |
| `finishing` | `rejected`, `expired`, `stale` | `error` of that kind with `local`; retry null (`reload` for `stale`) |
| `finishing` | a throw or `unavailable` | wait 1, 2, 4, 8, 8, 8... s (an `online` event cuts the wait short), next attempt, while `epoch() < endedAt + 55,000`; then `error: unsaved`, retry `finish` |
| `result`, `invited` | `openBoard(range)` | `board: loading`, then the data or `failed` (`openBoard` again retries); `closeBoard()` returns to `back` |
| `error` | `retry()` | what `retry` names: `starting: request`, `finishing`, or `location.reload()` |
| any but `playing`, `finishing` | `dismiss()` | `hidden` |

- **No pause.** `t` is `now() - t0`. A hidden tab stops `frame()` but not the clock; the second timer ends the round and
  sends the finish even if the tab never returns to the front.
- **Tap time.** `pointerDown` uses `timeStamp - t0`, or `now() - t0` when `|timeStamp - now()| > 1,000` (an old Safari reports
  epoch time), then the clamp of section 1. Outside the padded field, or refused by `tap()`: null, nothing recorded, no miss.
- **Taps are not lost.** At round end, before the first attempt, `storage` (sessionStorage) gets `mp.star-catch.pending` =
  `{ v: SIM_VERSION, runId, taps, local, endedAt }`, removed on `done`, `rejected`, `expired` and `stale`. A store created
  with an entry younger than 55 s opens in `finishing` and resumes; an older one is dropped. Retrying is safe because
  finish is idempotent on the digest.
- **One finish in flight.** Next runs a page's server actions one at a time, so a second call would only queue behind a
  stalled one: the store never issues a parallel finish. `slow` turns true 4,000 ms after round end without `done`.
- **What the player sees.** `finishing` shows the local score at once (the same code as the verdict) under "Saving your
  round"; `slow` adds "Still saving. Keep this page open."; `unsaved` shows the score, says it is not on the board, and
  offers "Try again" (the server answers `expired` once the deadline has passed).

## 9. Failure behaviour

- The page render adds no database read: only `stars === "1"` and whether the cookie exists. A missing migration or an
  unreachable database cannot break `/explore`; the sheep strolls and can be tapped as before.
- Every action catches everything and returns `unavailable`: a missing function (PostgREST `PGRST202`), a missing table, a
  timeout, `supabaseAdmin()` or `linkCustomerToAuthUser` throwing. One `console.error("[star-catch] ...")` per failure; no
  stack and no SQL text reaches the client. `rateLimitExceeded` already falls back to per-instance counting.
- Start: `error: unavailable` reads "The stars are not out right now. Try again in a little while." with "Try again" (with
  the switch off: the same line, no button). No round starts and the sky does not change. Database lost mid-round: the
  round plays on, then the finish retries of section 8 apply.
- Board: `board: "failed"` reads "The board could not be loaded" with a retry; the result screen works without `places`.
  Claim: `unavailable` keeps the cookie, shows nothing, and runs again on the next load.
- The store's methods never throw: a call that is not valid in the current phase is ignored.

**Open question:** on the baseline the best possible score runs from about 4,000 to 7,700 by seed, almost all of it from
drawing 2, 3 or 4 rainbows. Fixed counts (3 rainbow, 5 gold; only times and paths random) would make the board a contest of
skill, not of seed. Recommended; `02` owns the numbers.
**Open question:** every signed-in player is listed by first name and last initial without being asked. Recommended: the
result screen shows the exact name that will appear, next to the score.
