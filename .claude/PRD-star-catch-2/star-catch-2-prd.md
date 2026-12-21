# PRD — Star catch 2: a sky dome, a turquoise star, a poem at the sheep, and the board in Analytics

**Status:** in build (2026-12-21). Slices in [`issues/`](issues/README.md).
**Owner request (2026-12-21), in their words:**

> for our explore page, can we make the stars move in a more "spherical" perspective? the white
> lines are just suggestion references on how they can fly, normal stars can vary it's speed, some
> slow, some really fast as well, gold and rainbow stars are even faster and the speed is random
> but very very fast baseline like a real shooting star in real life we see in the sky,
> all stars will end and disappear off from the horizon, all direction will always go further
> down the horizon, but directions is totally random
>
> add a slower trailing sparkling star in cosmic turquoise which allow multiple clicks to earn
> multiplier points (max of 50 clicks before it disappears)
>
> remove "how to play instructions" let this game be a hidden discovery mechanic
>
> redesign the "start" modal card (im thinking when a click/tap on sheep will trigger a "story
> like narrative", maybe like a poem or haiku about cosmic sheep eating stars, then reveal a start
> button after 3 seconds, which will then start the game)
>
> add leaderboards in "Analytics" page.
>
> leaderboards in game only shows after the first play.

The reference screenshot drew white curves over the night sky: they start high in the sky, from the
top edge and from both sides, and bend downward as they go, each ending on the horizon line just
above the island. Some are long sweeps from one side, some drop almost straight down. None goes up.

**Builds on:** the Star catch PRD (`../PRD-star-catch/star-catch-prd.md`), ADR 0071 (server-replayed
scoring), `lib/star-catch/` (the simulation both the browser and the server run).

## Decisions

Items marked *design default* were chosen here; each is cheap to change in review.

1. **Every star flies across a sky dome and sets on the horizon.** Its path starts in the upper
   sky (the top edge, a side edge, or high in the sky itself) in a random direction and always
   bends down to end on the horizon line, where it fades out. Seen as if the sky were the inside of
   a sphere: high up the motion reads as sideways travel, near the horizon it turns downward, and
   the star grows smaller and dimmer as it nears the horizon. What is drawn is what is scored: the
   hit radius follows the drawn size.
2. **Speeds vary.** Ordinary stars each get their own speed, from slow drifters to quick ones.
   Gold and rainbow stars are much faster, at a random speed above a very fast floor, like a real
   shooting star. *Design default* for the starting numbers (tune within about 20% for play, and
   report what was chosen): ordinary stars 0.9 s to 4.5 s on screen, most around 2 to 3 s; gold
   0.55 s to 0.9 s; rainbow 0.4 s to 0.7 s, each still announced by its twinkle cue first.
3. **This is simulation version 2.** Changing paths changes scores, so `SIM_VERSION` becomes 2.
   Every stored version 1 round can still be re-derived by `pnpm star-catch:audit`. *Design
   default:* the leaderboard and "Your best" count version 2 rounds only (`BOARD_VERSIONS = [2]`):
   the rules changed enough that old totals cannot be compared. The game was staged, not promoted,
   so no visitor loses a place. Version 2 has not shipped, so slices 01 and 03 may both change it
   before the merge; each regenerates the golden file and the source hash.
4. **A turquoise star.** A slower star in cosmic turquoise with a long sparkling trail, flying the
   same dome. Every tap on it is a catch that earns stardust at the current multiplier and builds
   the combo; it stays in the sky while it is tapped, and after the 50th tap it is fully caught and
   swallowed by the wool. If it sets first, the taps already made keep their stardust. *Design
   defaults:* 2 a round, 6 to 8 s on screen, 5 stardust a tap (times multiplier, times 2 in a
   rainbow rush), any other star under the same tap is caught first.
5. **No How to play.** The game is found, not explained. The How to play link, its card and its
   copy go. The only hint is the poem.
6. **The sheep tells a poem.** Tapping the sheep opens a card with a short haiku about a cosmic
   sheep eating stars, its lines appearing one by one. The Start button appears after 3 seconds.
   Each poem hints at the game (stars fall, catch them, the sheep eats them).
7. **The leaderboard in the game appears after the first play.** Until a visitor has finished a
   round (any version 2 round of theirs, on this browser or their account), the card has no
   Leaderboard link. The result screen after a round still offers it.
8. **The leaderboard in the Admin Panel.** A Star catch tab on Analytics shows Staff the same
   boards visitors see (this week, all time) and how much the game is played.

## Rules that still hold

From the Star catch PRD, unchanged: the browser never sends a score; the server replays the taps;
the core is integer only with no trigonometry, floats, clocks or randomness (`determinism.check.ts`);
stardust is not Points and touches no money path; nothing outside the game's own card and dialogs
says there is a game (Staff screens excepted); copy says stardust, never points; sentence case, no em
dashes; no comments but `ponytail:`; no React effects outside `hooks/` and `components/ui/`;
`eslint-suppressions.json` never grows and is never edited; no new npm dependency.

## Slices

| # | Title | Blocked by |
|---|---|---|
| [01](issues/01-sky-dome-paths.md) | Stars fly a sky dome and set on the horizon (sim v2) | none |
| [02](issues/02-no-how-to-play.md) | How to play goes | none |
| [03](issues/03-turquoise-star.md) | The turquoise star | 01 |
| [04](issues/04-analytics-leaderboard.md) | The leaderboard on Analytics | none |
| [05](issues/05-poem-card.md) | The poem card, and the leaderboard after the first play | 02 |
