# 11 — Hardening: try to cheat it, re-derive every score, final screens

**Issue:** not filed
**Type:** AFK
**Status:** built (merged 2026-12-21). The end-to-end check is two files, one per size: `star-catch-e2e.check.ts` (1440x900) and `star-catch-e2e-phone.check.ts` (390x844). One repository test fails in a shallow clone only (`scripts/lint-baseline.test.ts`), not from this PRD.
**Blocked by:** 10
**Labels:** `enhancement`, `area:explore`, `security`

## Goal

The claims in the PRD's *Proof* section are each backed by a check that tries to break them,
any stored score can be re-derived by one command, and the owner has final screenshots.

## What to build

- **An attack suite**, `lib/star-catch/__tests__/attacks.test.ts`, run against the real
  action code with the in-memory RPC fake of slice 05. One named test per row of the threat
  table in `../design/03-game-engineering.md` section 4 marked "Stopped", each sending what an
  attacker would send and asserting both the reply and that the stored board is unchanged:
  a finish with extra fields (`score`, `result`, `stats`, `eligible`, `customerId`); a perfect
  tap list for another run's seed; the same finish twice with different taps; a finish for a
  run owned by another guest key and by another Customer; taps dated ahead of the server
  clock; taps out of order, 49 ms apart, 601 of them, outside the margin, non-integers,
  `NaN`, strings, a 2 MB array; a finish after the deadline; a start with a forged `sim`; a
  claim of one guest key by two Customers; a board read that tries a limit of 10,000; a name
  with markup. For the two rows marked "Not stopped", a test that documents the bound: a
  perfect bot's run is accepted and scored, and the dead-centre and instant variants are
  stored with `eligible = false`.
- **The same against SQL**: extend `supabase/tests/star-catch/` where a "Stopped" row rests on
  the database (exactly-once finish, owner match, the clock, privileges) and is not yet
  asserted there.
- **The audit**: `scripts/star-catch-audit.ts` and a `star-catch:audit` package script. It
  reads every finished run (service role, read only), checks the stored digest against the
  stored taps, replays `(sim_version, seed, field, taps)` and compares score and stats; prints
  one line per mismatch and exits non-zero if there is any; skips, and counts, runs of a sim
  version the code no longer has. It writes nothing. Test it in
  `scripts/check-star-catch-sql.sh`: store one honest run produced by the sim and one row
  tampered by hand (score raised by 10), and assert the audit names exactly the tampered one.
- **An end-to-end check** kept in the repo: `components/explore/star-catch/star-catch-e2e.check.ts`,
  a live check like `explore-resize.check.ts` (register it in the `LIVE` set of
  `scripts/checks.mjs`): against the preview at 1440x900 and 390x844 it finds the sheep,
  starts a round, plays it with the dev hook, and asserts the dialog's total equals the
  fixture's stored score; then replays the captured finish request and asserts the stored
  score does not change.
- **Production surface**: assert in a test that `window.__starCatch`, `?sheep=`, `?fx=` and
  any other dev hook are unreachable when `NODE_ENV === "production"` (build-time dead code or
  a guarded read, as `launched` is).
- **Kill switch**: with `star_catch_enabled` set to anything but `true`, Start answers "The
  stars are not out right now…" with no retry button and no round row is created (test).
- **Final screenshots** for the owner, into the scratchpad and listed in the reply, at
  1440x900 and 390x844: the page at rest by day and at night, the sheep close enough to read
  (a crop), the invitation card, How to play, mid-round with all three kinds, an absorb, a
  rainbow rush, "Got away", the result (signed in, guest), the leaderboard, the name step, the
  account home card.
- **Performance, measured where it can be**: in headless Chromium with 4x CPU throttling,
  the average frame time over a scripted round at 390x844 device scale 2, and the fx quality
  tier it settled on. Report the numbers; say that no real phone was measured.
- Update `issues/README.md` statuses and the PRD's *Status* line.

## Acceptance criteria

- [ ] `pnpm test lib/star-catch` passes with the attack suite; every "Stopped" row has a
      named test. Paste the test names.
- [ ] `scripts/check-star-catch-sql.sh` passes with the audit step; the audit flags exactly
      the tampered row.
- [ ] With the preview running, `pnpm checks --live components/explore/star-catch/star-catch-e2e.check.ts`
      (1440x900) and `…/star-catch-e2e-phone.check.ts` (390x844) pass.
- [ ] `pnpm lint`, `pnpm test` and `pnpm checks` pass on the whole repository (report any
      failure that predates this PRD separately, with proof it fails on `origin/main`).
- [ ] The screenshot list is complete and every image has been read.
- [ ] The reply ends with what the owner must do: apply the migration, play one round on a
      real phone, answer the open questions in the PRD.
