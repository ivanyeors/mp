# Star catch: the server replays every round, and stardust is not Points

Status: Accepted (owner request, 2026-12-20: "I want to create a simple game … as subtle as
possible as if it's discovered by accident", with a leaderboard where "no one can hack/cheat the
system"). The PRD is `.claude/PRD-star-catch/star-catch-prd.md`; the design is in
`.claude/PRD-star-catch/design/`. Items the PRD marks *design default* are for the owner to
confirm in review.

Amends ADR 0030 decision 23 (the Explore page): the hero text is removed and "Enter Mpillow"
moves to the header (f).

## Context

- **The Explore page has nothing to find.** It is a scene with a headline over it. The owner
  wants a hidden game: a glowing sheep strolls the island, and a tap on it starts a 60-second
  round of catching falling stars. The result goes on a public leaderboard.
- **A leaderboard is worthless if it can be forged.** Anything the browser reports can be
  edited. A list of real Customers' names needs scores the server worked out itself.
- **Points are money.** A point is worth S$0.01 (ADR 0030). A game score that could become
  Points would turn every cheat into a payout.
- **The browser draws the stars.** For the game to feel right, the stars must fall in the
  browser at the frame rate. So the browser must know where they will be.

## Decision

- **(a) Stardust is not Points.** The round's total is **stardust**. It has no money value, is
  never exchanged for anything, and nothing in Star catch reads or writes `points_ledger` or any
  money path. There are no prizes, vouchers or draws. A prize of any kind would change what
  cheating can win, so it needs a new ADR first.
- **(b) The server decides every score by replaying the round.** `startStarCatch` inserts a run
  row with a seed the database draws, the field, the sim version, the start time on the
  database clock and a deadline. The browser never sends a score. It sends only the run id and
  its tap list (`[ms, x, y, …]`, integers in field units). `finishStarCatch` re-runs the
  simulation in `lib/star-catch/` from the stored seed and writes the result in one
  `UPDATE … WHERE status = 'open'`, so a run is finished exactly once however many requests
  race. The row keeps the taps and their SHA-256, so any score can be re-derived from
  (sim version, seed, taps). `pnpm star-catch:audit` does that for every stored run. No action
  accepts a score or a name. The tables have RLS on and no policy, nothing is granted to `anon`
  or `authenticated`, and every function is for `service_role` only.
- **(c) The simulation is integer-only and versioned.** One pure simulation serves the browser
  and the server: a seeded 32-bit PRNG, star paths evaluated with exact integer arithmetic, and
  hit tests on squared distances. No floats, trigonometry, clocks or randomness, so the same
  inputs give the same result on every engine. `lib/star-catch/determinism.check.ts` parses the
  source and fails on anything else. `SIM_VERSION` changes whenever any result could change; a
  run keeps the version it started with, and a stale browser is told to reload.
  `BOARD_VERSIONS` lists the versions ranked together: a fix that keeps the scale appends to it,
  and a change of values starts a new board.
- **(d) What this does not stop: a program that plays perfectly in a real browser.** The
  browser must know the seed to draw the stars, so a program can read it and tap every star at
  the right time. No design that lets the browser draw the stars can stop that. A bot that adds
  a little aim noise and human reaction times is not flagged and scores within about 1% of
  perfect. We bound it instead:
  - **60 real seconds a run.** A tap list cannot run ahead of the database clock, and nothing
    is accepted after the deadline.
  - **Rate limits.** Starts: 40 per 10 minutes per IP, and 12 per 10 minutes and 200 a day per
    owner. Finishes, board reads and claims have their own per-IP limits.
  - **Three open rounds** per owner at most.
  - **Plausibility flags** that quietly keep inhuman runs off the board: dead-centre taps,
    instant reactions and metronome timing. A flagged run is still scored and shown to its
    player; it is never ranked, and no reply says why.
  - **The block list.** Staff can keep a Customer off the board (`star_catch_blocks`).
  - **No prize.** Stardust buys nothing, so the most a cheat can win is a name on a list.

  This was accepted because the only other way, streaming every tap to the server during the
  round, still cannot tell a bot from a person and costs a request per tap. With no prize the
  harm is small, and Staff can remove a name at once.
- **(e) The board's names, hiding, blocks and guests.** The board shows first name and last
  initial ("Ivan Y."), read from the Customer when the board is read, never stored with a run
  and never an email. A Customer with no first name is not listed until they give one. Any
  listed Customer can hide themselves with one link (`star_catch_hidden`). Staff can block a
  Customer. A guest plays under a random key in an httpOnly cookie (`mp_sc_guest`, 30 days);
  the database holds only its SHA-256. After sign-in, the guest's finished rounds move to their
  Customer once, and the guest key is cleared in the same statement, so two accounts cannot
  claim one round.
- **(f) The Explore page's hero text is removed, and "Enter Mpillow" moves to the header.**
  The island moves to the centre of the screen. After the launch the header holds the logo, an
  "Enter Mpillow" pill and the account link, and the page keeps a visually hidden heading. This
  amends ADR 0030 decision 23, which had the page say the site is live with an "Enter Mpillow"
  button. The pre-launch countdown and claim stay as a small strip under the header; that state
  is no longer shown, but its code and tests stay.
- **(g) No keyboard play in version 1.** Keyboard and screen-reader users can reach the sheep
  through a visually hidden button, and can read the card and the leaderboard. They cannot play
  a round. (2026-12-21: How to play is gone; see the amendment below.) A key that aims for you would beat every pointer player, and a moving
  crosshair is a second way to play that would need its own rules and tests.

## Consequences

- **A perfect bot can top the board.** That is the limit in (d), stated plainly. The weekly
  board starts again every Monday 00:00 Singapore time, flagged runs are never ranked, and Staff
  can block. If a prize is ever wanted, this record must be revisited first.
- **Every rule change bumps `SIM_VERSION`.** Old runs are only ever recomputed with the code of
  their own version. Since version 2 (Star catch 2, 2026-12-21) the older core is kept beside the
  current one as a frozen copy in `lib/star-catch/v<N>/`, held to the hash it shipped with, so the
  audit replays it without git history.
- **New tables hold game data only:** runs, blocks and hidden Customers. Runs keep no IP, user
  agent or name. Guest runs are kept 30 days. A Customer's runs are kept 35 days, then only
  their best eligible run per sim version.
- **The Explore page no longer has a headline.** The game stays hidden: nothing outside its own
  card and dialogs says there is a game.

## Considered options

- **Trust the browser's score**: rejected. Anyone can post any number.
- **Run the round on the server and stream the stars**: rejected. Every star would wait on a
  network round trip, and a bot in the browser still sees the stars as they arrive.
- **Stream every tap during the round**: rejected for version 1. It tightens slow-motion play
  but cannot stop a bot, and costs a request per tap.
- **Stardust as Points**: rejected. It would make every cheat a payout and touch the money
  paths.
- **Keyboard play with an aiming key**: rejected for version 1, as in (g).

## Amendment (2026-12-21): no How to play

Owner request, 2026-12-21: "remove 'how to play instructions' let this game be a hidden discovery
mechanic" (Star catch 2 PRD, `.claude/PRD-star-catch-2/star-catch-2-prd.md`, decision 5). The
card no longer has a How to play link or view, and nothing in the game explains its rules: a
visitor learns them by playing. Keyboard and screen-reader users still reach the card through
the visually hidden button, where they can start a round and open the leaderboard, as in (g).
The screen-reader line on the card says only that the game is played by tapping or clicking and
that the leaderboard is open to everyone.
