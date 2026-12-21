# 04 — The leaderboard on Analytics

**Type:** AFK. **Blocked by:** none. **Branch:** `prd/star-catch-2/04-analytics-leaderboard`.

## Goal

Staff see the Star catch leaderboard, and how much the game is played, in the Admin Panel's
Analytics page (PRD decision 8).

## What to build

- A **Star catch** tab on `app/[lang]/settings/analytics/` (add it to `tabs.ts` with a label and a
  one-line question, and fix the "Six views" intro count). Behind the page's existing `analytics`
  permission; the data is read server-side with the admin client, never from the browser.
- **The boards:** This week and All time, ranked exactly as visitors see them (same eligibility,
  same order, `BOARD_VERSIONS` from `lib/star-catch/version.ts`), top 100. Each row: place, the
  name as shown publicly, stardust, when that round finished; and, for Staff with the `customers`
  permission, a link to the Customer. Read through `star_catch_bests` / `star_catch_board` or the
  runs table as fits; reuse `lib/star-catch/server.ts` helpers (`publicName`) rather than
  re-implementing them.
- **How much it is played:** for the week and all time, rounds finished, players (Customers and
  guests separately), and how many rounds were kept off the board (not eligible, blocked or hidden
  players), so Staff can see if anything needs a look.
- The tab says when the week resets (Monday 00:00 Singapore time) and that the page's period does
  not apply here (as the Retention tab says for itself).
- **No migration if it can be avoided.** If one is truly needed, it is additive only, in a new
  file, with a SQL test in `scripts/check-star-catch-sql.sh` style, and you say so plainly: the
  owner has to apply it.
- Empty and error states: no rounds yet; the database functions missing (the tab says so and the
  rest of Analytics works).

## Acceptance criteria

1. Tests: the tab parses from `?tab=`, the ranking matches the public board for the same rows
   (ties included), names are the public names, the Customer link shows only with the `customers`
   permission, and the read refuses a caller without `analytics`.
2. `pnpm lint`, `pnpm typecheck` and the Analytics and Star catch tests pass.
3. Screenshots of the tab at 1440x900 and 390x844 with sample rounds (extend the preview fixtures
   if they have none), and its empty state.
