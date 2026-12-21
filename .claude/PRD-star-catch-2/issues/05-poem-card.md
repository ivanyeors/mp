# 05 — The poem card, and the leaderboard after the first play

**Type:** AFK. **Blocked by:** 02 (start from its branch). **Branch:** `prd/star-catch-2/05-poem-card`.

## Goal

Tapping the sheep tells a short story before the game: a haiku about a cosmic sheep eating stars,
then the Start button appears after 3 seconds (PRD decision 6). The card offers the leaderboard
only to someone who has played (decision 7). Two commits: the poem card, then the leaderboard rule.

## What to build

- **The poem.** A small set of haiku (5-7-5), one per opening, not the same one twice in a row.
  Each hints at the game: stars fall, the sheep eats them, catch them. Starting drafts (refine, keep
  the syllable counts):
  - "Stars fall like clover / a hungry sheep made of space / grazes on the light"
  - "Wool full of night sky / the little sheep looks upward / tastes a falling star"
  - "Each star it swallows / becomes a freckle of light / deep in its soft fleece"
  - "Hush, the sky is ripe / catch the stars before they set / feed the cosmic sheep"
- **The card.** Redesign `components/explore/star-catch/invite-card.tsx` as a story card that
  belongs to the night scene: the lines appear one after another, then after 3 s from opening the
  Start button appears. It replaces "Help the sheep catch falling stars. One round takes 60
  seconds." Keep "Your best" once there is one, quietly, and the "Turn your phone upright to play"
  case. Close works at any time. The 3 s timer lives in a hook (no effects in components) or in CSS.
- **Accessibility.** The poem is readable at once by a screen reader (the reveal is visual only);
  Start is not focusable or clickable before it appears, and when it appears it is announced and
  reachable without hunting (decide whether it takes focus, and say why). Reduced motion: no
  movement, the lines are shown at once, Start still appears at 3 s.
- **Leaderboard after the first play (second commit).** The card shows the Leaderboard link only
  once the visitor has finished a round: the viewer's best (the store's `best`, which counts
  `BOARD_VERSIONS` rounds of this browser's guest key or the account) is not null, or a round
  finished in this visit. The result dialog's Leaderboard stays. The `?stars=1` return after a
  guest signs in still opens the board.
- **Copy** in `copy.ts`: sentence case, no em dashes, stardust never points, nothing outside the
  card says there is a game.

## Acceptance criteria

1. Tests: a poem shows on opening, not the same twice in a row; Start is absent or inert before
   3 s and works after; Close works before 3 s; with reduced motion the lines show at once and
   Start still waits 3 s; each haiku is 5-7-5 by a syllable table kept in the test.
2. Tests: no Leaderboard link on the card for a first-time visitor; it appears when the store has
   a best, and after a round finishes in the same visit.
3. `pnpm lint`, `pnpm typecheck` and the Star catch tests and checks pass.
4. Screenshots at 1440x900 and 390x844: the card at 0.5 s (poem appearing, no Start), at 3.5 s
   (Start shown), a first-time card without Leaderboard, and a returning player's card with it.
