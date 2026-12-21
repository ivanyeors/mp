# 05 — Runs in the database, and the server actions that are the only way in

**Issue:** not filed
**Type:** AFK, owner applies the migration (`supabase/`)
**Status:** built (merged 2026-12-20; the migration was applied to production on 2026-12-21 at the owner's request, ledger version `20261221100000`)
**Blocked by:** 04
**Labels:** `enhancement`, `area:explore`, `security`

## Goal

A round is a server-owned row. The browser can start one, finish it once with its taps, claim
guest rounds after sign-in and read the board, and can do nothing else: no path accepts a
score or a name, and no table is reachable from the browser.

## What to build

Design: `../design/03-game-engineering.md` sections 3 to 7 and 9 (the file was revised after
the PRD was reconciled: it now encodes the rules of `05` and carries SQL for the viewer and the
name). Its migration text in section 5 passed its own assertions on Postgres 16; start from it.
Where it differs from the PRD, the PRD wins. The differences to apply:

- **`DEADLINE_MS = 128000`** (60 s round, 8 s start, 60 s grace), not 189000.
- **Guest rounds are kept 30 days**: the cookie's `maxAge`, the sweep, the claim window and
  the tests, wherever the spec says 7 days.
- **Countdown 1,500 ms** from the start reply to t0 (the spec says 1,000).
- **Migration** `supabase/migrations/20261221100000_star_catch.sql`, idempotent (run twice).
  Check it against the real schema first (`site_settings`, `customers.first_name` /
  `last_name`): read the migrations that create them.
  - A Customer with no usable first name is not listed (the spec's `star_catch_bests` already
    ranks named Customers only; never "Stargazer").
  - New table `star_catch_hidden (customer_id primary key references customers on delete
    cascade, created_at)`, RLS on, nothing granted: a Customer who hid themselves. Bests,
    board and place skip them. New function `star_catch_set_hidden(p_customer_id, p_hidden)`.
  - The result screen needs: the owner's best before this run, and for a Customer on the week
    board their rank and the display name and score of the row directly above (null at rank
    1). Use the spec's `star_catch_viewer` and the board's row above the viewer; add a function
    only if they do not cover it.
  - `star_catch_set_name` as in the spec (fills `first_name` / `last_name` only where empty);
    the action that calls it is slice 10.
- **`lib/star-catch/server.ts`**: constants (`DEADLINE_MS = 128000`, `TAP_TOLERANCE_MS = 250`,
  `BOARD_LIMIT = 20`, `GUEST_COOKIE`), the guest key and its hash, owner resolution, the RPC
  wrappers. **`lib/star-catch/plausible.ts`**: the three flags of `03` section 4 (use the
  star's `spawnMs - cueMs` for the "instant" flag), with tests on synthetic rounds: centre-
  tapping and instant bots always flagged, human-like play (aim error 4 to 25 units, reaction
  from 300 ms) never flagged over 500 rounds.
- **`lib/rate-limit.ts`**: add `ipFromHeaders(h: Headers)` and have `clientIp` call it.
- **`app/[lang]/explore/star-catch-actions.ts`** (`"use server"`): `startStarCatch`,
  `finishStarCatch`, `claimStarCatchRuns`, `readStarCatchBoard`, with the steps, states and
  rate limits of `03` section 3. Each body is one `try`; failures log `[star-catch] …` and
  return `{ state: "unavailable" }`.
  - `startStarCatch` also returns `best: number | null` (the owner's best).
  - `finishStarCatch`'s `done` reply: `result` (the sim's `Result`), `guest`,
    `best: { before: number | null, isNew: boolean }`,
    `week: { rank: number, above: { name: string, score: number } | null } | null`,
    `wouldRank: { week: number, all: number } | null` (guests), `shownAs: string | null`,
    `needsName: boolean`, `onBoard: boolean` (false when hidden, blocked, flagged, unnamed, or
    not a Customer). A flagged run answers exactly like a clean one except that it has no
    rank; no field says "flagged".
  - A signed-in user who is not a Customer (Staff) plays as a guest key and is never moved
    onto the board.
- **SQL tests**: `scripts/check-star-catch-sql.sh` and `supabase/tests/star-catch/`
  (`fixture.sql`, `assert-runs.sql`, `assert-board.sql`, `assert-claim.sql`,
  `assert-retention.sql`, `assert-privileges.sql`) as `03` section 7, plus: hidden Customers
  are absent and can come back; an empty first name is absent; `star_catch_standing` returns
  the right "above" row and best-before. The six-way concurrent finish gives exactly one
  `finished`. Add the script to the `sql` job and path filter in `.github/workflows/ci.yml`,
  and to `scripts/checks.mjs` if SQL scripts are listed there.
- **Action tests** (Vitest, the RPC layer faked in memory with the same semantics): every
  refusal of `finishStarCatch` steps 1 to 9 has a test that sends that exact bad input and
  gets `rejected` (or `expired` / `stale`), and the fake's stored score is never one the
  client supplied: a forged extra field `score: 999999` in the input is ignored; taps recorded
  on one seed and sent for another run score what the replay says; a second finish with the
  same taps returns the stored result; with other taps, `rejected`.
- **Preview**: `.claude/skills/preview/fixtures/` gains `rpc` stand-ins for every
  `star_catch_*` function, keeping runs in memory with the same rules (one finish, owner
  match, deadline), and three seeded board rows, so the game can be played end to end against
  the preview.
- **Privacy policy**: add `mp_sc_guest` to the cookie list wherever the site lists its cookies
  (search for an existing cookie name); if there is no such list, say so in the reply.

## Acceptance criteria

- [ ] `scripts/check-star-catch-sql.sh` passes on a throwaway Postgres 16: migration twice,
      every assert file, the race step. Paste its output.
- [ ] `scripts/check-rls-open-policies-sql.sh` and `scripts/migration-data-change.check.ts`
      still pass with the migration in place.
- [ ] `pnpm test` for the action and plausibility tests passes; each refusal has its own test.
- [ ] No exported action, and no RPC it calls, takes a score, a name, a customer id or a guest
      hash from the client: assert it in a test that reads the action signatures, and say how.
- [ ] With the preview running, a script (Node, calling the actions through the page with
      Playwright or the fixture directly) starts a run, replays the sim locally with a few
      taps, finishes, and reads the same score back; the board shows the seeded rows.
- [ ] Nothing under `lib/star-catch/` core changed (the source hash check still passes).
- [ ] The reply says: "the migration is not applied anywhere; the owner applies it".
