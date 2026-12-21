# 02 — How to play goes

**Type:** AFK. **Blocked by:** none. **Branch:** `prd/star-catch-2/02-no-how-to-play`.

## Goal

The game is discovered, not explained (PRD decision 5).

## What to build

- Remove the How to play link from the card, the `howto` phase from the store
  (`lib/star-catch/store.ts`: the phase, `showHowTo`, `closeHowTo`), the hook's `howto`/`back`
  (`hooks/use-star-catch.ts`), the How to play view in `components/explore/star-catch/invite-card.tsx`
  and `COPY.howto` in `copy.ts`. Anything that still names How to play (the screen-reader line
  `COPY.invite.sr`, analytics events, checks, tests, ADR 0071 line 82, `CONTEXT.md`) is updated, with
  a dated line where a decision record changes.
- Keyboard and screen-reader users still reach the card through the hidden sheep button, and can
  start and reach the leaderboard.
- Leave the card's Start and Leaderboard otherwise as they are: slice 05 redesigns the card.

## Acceptance criteria

1. No route, phase, handler, copy or check for How to play remains (`grep -ri "how to play\|howto"`
   over `lib/ components/ hooks/ app/` finds nothing but this slice's tests saying it is gone).
2. A test shows the store never enters a How to play phase and the card offers no such control.
3. The card still opens from the sheep and from the hidden button, Start starts a round, and the
   Star catch tests, `pnpm lint` and `pnpm typecheck` pass.
4. Screenshots of the card at 1440x900 and 390x844.
