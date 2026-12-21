# 01 — Glossary, ADR 0071, and the Explore page's dated lines

**Issue:** not filed
**Type:** AFK
**Status:** built 2026-12-20
**Blocked by:** none
**Labels:** `documentation`, `area:explore`

## Goal

The decisions are written down where the next session will look: ADR 0071, the new glossary
terms, and dated lines where older text no longer matches the Explore page.

## What to build

- `docs/adr/0071-star-catch-server-replayed-scoring.md` and its row in `docs/adr/README.md`,
  in the form of ADR 0070. It records, from the PRD:
  - (a) stardust is not Points: no money value, never exchanged, nothing touches
    `points_ledger`; a prize needs a new ADR;
  - (b) the server decides every score by replaying the tap list against the seed it drew
    (`lib/star-catch/`), written exactly once; taps and their SHA-256 are kept so any score can
    be re-derived;
  - (c) the simulation is integer-only and versioned (`SIM_VERSION`, `BOARD_VERSIONS`), and
    `determinism.check.ts` enforces it;
  - (d) what is not stopped: a program that plays perfectly in a real browser. The bounds
    (60 real seconds a run, rate limits, three open rounds, plausibility flags, the block list,
    no prize) and why that was accepted;
  - (e) the board shows first name and last initial read from the Customer at read time, a
    Customer can hide themselves, Staff can block; guests play under a hashed cookie key and
    their finished rounds move to their Customer once on sign-in;
  - (f) the Explore page's hero is removed and "Enter Mpillow" moves to the header: this
    amends ADR 0030 decision 23;
  - (g) no keyboard play in version 1, and why.
- `CONTEXT.md`: new terms, each with an *Avoid* line, near **Explore page**: **Star catch**,
  **Stardust** (avoid: points, score, coins), **Round** (one 60-second play; the row is a
  *run*), **Star / Gold star / Rainbow shooting star**, **Combo**, **Rainbow rush**,
  **Leaderboard** (this week / all time), **Guest round**. Update **Explore page** with a line
  dated 2026-12-20: the hero text is gone, the island is centred, "Enter Mpillow" is in the
  header.
- `CONTEXT.md` gives the Explore launch as 31 December 2026; the code
  (`lib/explore/launch.ts`) says 15 December 2026 23:59 Singapore time and the page is in its
  after-launch state. Correct `CONTEXT.md` to the code.
- ADR 0030: a dated line under decision 23 pointing to ADR 0071 (f). Do not rewrite the
  decision.
- If `docs/data-flows/` has a page that covers the Explore page, add the Star catch flow
  (start, finish, claim, board) to it; if not, add `docs/data-flows/star-catch.md` in the form
  of its neighbours.

## Acceptance criteria

- [ ] ADR 0071 exists, is indexed, and states (a) to (g); it names the limit in (d) plainly.
- [ ] Each new term is in `CONTEXT.md` with an *Avoid* line; the launch date matches
      `lib/explore/launch.ts`.
- [ ] ADR 0030 decision 23 carries the dated pointer.
- [ ] `pnpm checks` passes for any docs check that reads these files (run the whole of
      `pnpm checks` and report failures that predate this slice separately).
