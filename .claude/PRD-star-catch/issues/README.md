# Star catch: vertical slices (issues)

A breakdown of the PRD (`../star-catch-prd.md`). Each slice can be shown working by itself.

- **Tracker:** not filed on GitHub.
- **Owner decisions:** from the request of 2026-12-20; design defaults are marked in the PRD.
- **Branches:** each slice on `prd/star-catch/<NN>-<slug>`, merged into
  `claude/eager-hopper-nxluo0` once its checks pass and the reviewer finds no gap. No pull
  request until the owner asks.

## Slices

| # | Title | Type | Status | Blocked by |
|---|-------|------|--------|------------|
| [01](01-glossary-and-adr.md) | Glossary, ADR 0071, dated lines | AFK | to build | none |
| [02](02-scene-relayout.md) | The island in the centre, the hero text gone | AFK | to build | none |
| [03](03-account-home-explore-card.md) | "Step into Explore" on the account home | AFK | built | none |
| [04](04-simulation.md) | The simulation: `lib/star-catch/` | AFK | to build | none |
| [05](05-database-and-actions.md) | Runs in the database, and the server actions | AFK, owner applies the migration | to build | 04 |
| [06](06-the-sheep.md) | The sheep | AFK | to build | 02 |
| [07](07-star-effects.md) | Stars, trails and the absorb | AFK | to build | 06 |
| [08](08-client-store.md) | The client store | AFK | to build | 04, 05 |
| [09](09-the-round.md) | The round: from a tap on the sheep to a counted total | AFK | to build | 06, 07, 08 |
| [10](10-leaderboard-and-accounts.md) | The leaderboard, the guest's way onto it, and the name | AFK | to build | 09 |
| [11](11-hardening.md) | Hardening: try to cheat it, re-derive every score, final screens | AFK | to build | 10 |

## Waves

- **Wave 1:** 01, 02 and 04 in parallel (docs; `components/explore/`; `lib/star-catch/`). 03
  is built.
- **Wave 2:** 05 (`supabase/`, `app/[lang]/explore/star-catch-actions.ts`, `lib/star-catch/`
  server files) and 06 (`components/explore/`) in parallel.
- **Wave 3:** 07 (`components/explore/`) and 08 (`lib/star-catch/store.ts`) in parallel.
- **Wave 4:** 09. **Wave 5:** 10. **Wave 6:** 11, then the final screenshots for the owner.

```mermaid
graph TD
  s01[01 Glossary and ADR]
  s02[02 Scene re-layout]
  s03[03 Account home card]
  s04[04 Simulation]
  s05[05 Database and actions]
  s06[06 The sheep]
  s07[07 Star effects]
  s08[08 Client store]
  s09[09 The round]
  s10[10 Leaderboard and accounts]
  s11[11 Hardening]
  s04 --> s05
  s02 --> s06
  s06 --> s07
  s04 --> s08
  s05 --> s08
  s06 --> s09
  s07 --> s09
  s08 --> s09
  s09 --> s10
  s10 --> s11
```

## Every slice

- Read the PRD, this slice, and the design files it names in `../design/`. Where the PRD and
  a design file differ, the PRD wins (*Reconciled decisions*).
- Code rules: no comments but `ponytail:`; no React effects outside `hooks/` and
  `components/ui/`; lint clean; `eslint-suppressions.json` never grows and is never edited.
- No new npm dependency. three.js, Vitest, `fast-check` and Playwright are already here.
- Stardust is not Points: nothing in this PRD reads or writes `points_ledger` or any money
  path (`.claude/rules/money.md`).
- Nothing outside the game's own card and dialogs says there is a game.
- Dev-only hooks (`?sheep=`, `?fx=`, `window.__starCatch`) are unreachable in production.
- For anything a person sees: `preview shoot` at 1440x900 and 390x844; read every screenshot
  and fix what looks wrong. Use your own preview ports if another agent is on 3100 / 54329,
  and stop only what you started.
- Return the commands you ran and their real output.
