# 08 — The client store

**Issue:** not filed
**Type:** AFK
**Status:** built (merged 2026-12-20)
**Blocked by:** 04, 05
**Labels:** `enhancement`, `area:explore`

## Goal

One plain TypeScript object owns the whole game on the client: which phase it is in, the live
round, the tap list, the calls to the server and what happens when they fail. It has no React,
no three.js and no clock of its own, so every path is driven by tests with a fake clock.

## What to build

Design: `../design/03-game-engineering.md` section 8 (the store, its transition table, tap
time, "taps are not lost", one finish in flight) and section 9; phases and rules that cut
across them from `../design/05-gameplay-ux.md` section 1. PRD changes: the countdown is
1,500 ms; the store's own save retries run for 55 s, then `error: unsaved` with a manual
retry until the server says `expired`.

- `lib/star-catch/store.ts`: `createStarCatchStore(deps)`; `deps` = the four actions (and the
  name and hide actions as optional functions, wired in slice 10), `now()`, `epoch()`,
  `setTimer`, `clearTimer`, `storage`, `onOnline`, `reload()`.
- **Snapshot** as `03` section 8, with these changes for the UX flow:
  - `invited` carries `best: number | null` once known; `starting` has steps `request` and
    `countdown` (with `beat: 0 | 1 | 2`);
  - `playing.hud` = stardust, combo, multiplier, progress to the next step, `rushUntil`,
    seconds left, the four rainbow pips (`pending | caught | away`), best and whether it has
    been passed, `leaveArmed`;
  - `finishing` carries the local `Result`; `result` carries the server's `done` reply whole;
  - phases `name`, `claiming` and `board` exist with their data, and transitions in and out,
    but the actions behind `name` and hide may be absent (`deps` optional) until slice 10;
  - errors: `start`, `rest` (rate limit or `busy`), `save`, `save-gone`, `refused`, `claim`,
    `stale`.
- **Methods**: `open`, `showHowTo`, `closeHowTo`, `dismiss`, `start(rect)`, `setRect`,
  `pointerDown(clientX, clientY, timeStamp)`, `frame()`, `leave()` (first call arms for
  3,000 ms, second leaves; nothing is sent), `retry`, `openBoard(range)`, `closeBoard`,
  `claim`, `playAgain`. A call that is not valid in the current phase does nothing; no method
  throws.
- **Events for the scene**: `frame()` returns the fractional time, the round and the sim
  events since the last call (catch, near, empty, escape), plus one-off cues: countdown beats,
  go, the last-five-seconds beats, end. The HUD snapshot changes only on a sim event, a second
  ticking over, or the leave arming: never per frame.
- **Taps**: recorded only when `tap()` accepts them, with the time clamp of `03` section 1; a
  tap outside the padded field, during the lockout, or after the end is not recorded and is
  not an empty tap.
- **No pause**: time is `now() - t0`; a second timer ends the round at `durationMs + 50` even
  if no frame runs.
- **Pending save**: `sessionStorage` entry at round end, resumed by a store created within
  55 s, dropped after.
- **Verdict**: the result shown is the server's. If its `score` differs from the local one,
  log `[star-catch] verdict mismatch` once and show the server's.

## Acceptance criteria

- [ ] `pnpm test lib/star-catch/__tests__/store.test.ts` covers, with a fake clock and fake
      actions: every row of the transition table of `03` section 8 and every "leaves by" of
      `05` section 1 that the store owns; a whole round played by the test (taps aimed with the
      sim's own star positions) whose finish payload replays on the "server" fake to the same
      result; start failing once then succeeding; start `busy`, `stale`, `off`; finish failing
      1, 2, 4, 8 s apart, cut short by `online`, then `unsaved` after 55 s; `rejected`,
      `expired`, `stale`; a resumed pending save; leave armed then timing out; leave twice; a
      hidden tab (no `frame()` calls) still finishing; `getSnapshot()` returning the same
      object when nothing changed (required by `useSyncExternalStore`).
- [ ] The finish payload is exactly `{ runId, taps }`: a test asserts the keys.
- [ ] A property test: for random tap streams and frame times, the taps the store recorded
      replay (`replay(...)`) to the result the store showed locally.
- [ ] The store file imports nothing from `react`, `three`, `next` or `components/`.
- [ ] Lint clean; the determinism check still passes (the store is classified as not core).
