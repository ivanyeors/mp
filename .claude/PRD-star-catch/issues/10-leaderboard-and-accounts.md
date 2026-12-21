# 10 — The leaderboard, the guest's way onto it, and the name

**Issue:** not filed
**Type:** AFK
**Status:** built (merged 2026-12-21; reviewed twice, findings fixed in the slice 11 branch; board, staff, name and hide live checks pass one at a time)
**Blocked by:** 09
**Labels:** `enhancement`, `area:explore`, `security`

## Goal

A finished round is placed: the player sees their rank this week and the name just above
them, can read the leaderboard, and a guest can sign in and find that same round on the board
under their name. A Customer with no name is asked for one; anyone can hide themselves.

## What to build

Design: `../design/05-gameplay-ux.md` sections 1 (phases `result`, `board`, `name`,
`claiming`, the errors), 2 (C1, C2, C3, D1, D2), 4 and 5; `../design/03-game-engineering.md`
section 6 (the claim). PRD: guest rounds are kept 30 days; a Customer with no first name is
not listed.

- **Result, full**: rank and rival lines (`result.rank`, `top20`, `top3`, `lead`,
  `rival`, `rival.best`), "Shown as {name}.", "A new personal best!", the first-round line,
  C3's eyebrow after a claim. All figures come from the `done` reply.
- **Guest result (C2)**: "Put {n} stardust on the leaderboard", "That round would be {place}
  this week…", `LoginForm audience="customer" nextPath="/{lang}/explore?stars=1"
  submitLabel="Email me a sign-in code"` (the props the flower dialog uses), the tip line,
  "This round is kept on this browser for 30 days." Play again and Leaderboard stay below it.
- **Return and claim**: the page reads `stars` from `searchParams` and whether the guest
  cookie exists (no database read), and passes `claimStars`. Signed in with the cookie: the
  store goes to `claiming`, calls `claimStarCatchRuns`, strips `?stars=1` with
  `history.replaceState` (as `claim` and `flower` are), then `name` if needed, else the result
  (C3) or the board. Signed out with `?stars=1`: stripped and ignored.
- **Leaderboard (D1)**: `Tabs` This week / All time, top 20, the viewer's row marked "(You)"
  or pinned below with their real rank, the guest's pinned line, empty states, "A new week
  starts every Monday at 00:00, Singapore time.", a failed load with a retry. Reachable from
  the invitation card and the result.
- **Name step (D2)**: a new action `saveStarCatchName({ first, last })` in
  `star-catch-actions.ts`: signed-in Customer only; letters (any script), spaces, hyphens and
  apostrophes, 1 to 30 after trimming, last name optional; writes `first_name` and
  `last_name` only where the stored value is empty (never overwrites a name), through
  `star_catch_set_name` (slice 05); rate limited
  (5 per 10 minutes per Customer); returns the display name. "Not now" keeps the run and
  shows "Add your name to join the leaderboard".
- **Hide**: a quiet link under the leaderboard for a signed-in Customer, "Hide me from the
  leaderboard" / "Show me on the leaderboard", calling a new action `setStarCatchHidden({
  hidden })` (`star_catch_set_hidden`, slice 05); the board re-reads after it. Copy when
  hidden, in place of the pinned row: "You are hidden from the leaderboard."
- **Not a Customer** (Staff signed in): "Staff and partner accounts are not on the
  leaderboard."
- **Analytics**: `star_catch_sign_in`, `star_catch_placed`.
- **Preview fixtures**: a guest with a finished round and a cookie, a Customer with no first
  name, a Customer ranked 47th, an empty week.

## Acceptance criteria

- [ ] Component tests for every stage and line of copy in `05` section 5 that this slice
      owns, including ordinals ("1st", "2nd", "3rd", "11th", "21st", "112th"), the singular
      and plural rainbow lines, and each empty and failed state.
- [ ] Action tests (the RPC layer faked as in slice 05): `saveStarCatchName` refuses a
      signed-out caller, digits, an email address, 31 characters and an empty first name;
      never overwrites an existing first or last name; `setStarCatchHidden` only ever acts on
      the caller's own Customer (no id in its input); the claim moves finished guest rounds
      once and a second call moves nothing.
- [ ] A Playwright run against the preview: play a round as a guest; the result shows "would
      be {place}"; sign in through the form (the preview's sign-in path); the page returns to
      `/explore`, the `stars` parameter is gone from the address bar, and the leaderboard
      shows that round's total under the fixture Customer's name with "(You)". Screenshots at
      1440x900 and 390x844 of C1, C2, C3, D1 (in the top 20, pinned, guest, empty), D2 and the
      hidden state. Return the paths; read every screenshot.
- [ ] A Customer with no first name: after a round the name step shows; "Not now" leaves them
      off the board; saving puts them on it as "First L.".
- [ ] Hide then show: the row disappears from the board for everyone and returns.
- [ ] No reply to the browser contains an email address, a customer id, or another player's
      full last name: a test walks the board and finish replies of the fake and asserts their
      keys and that names match `^.{1,16}( .\.)?$`.
- [ ] Lint clean; `eslint-suppressions.json` unchanged; every earlier slice's tests and checks
      pass.
