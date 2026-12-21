# 03 — The turquoise star

**Type:** AFK. **Blocked by:** 01 (start from its branch). **Branch:** `prd/star-catch-2/03-turquoise-star`.

## Goal

A slower, trailing, sparkling star in cosmic turquoise that can be tapped again and again for
stardust at the current multiplier, up to 50 taps, then is swallowed by the wool (PRD decision 4).

## What to build

- **Core (version 2, extended in place).** A fourth kind, `turquoise`. Defaults from the PRD: 2 a
  round in seeded windows, 6 to 8 s on screen, flying the sky dome of slice 01 and setting on the
  horizon. Each tap within its (perspective) radius is a catch: `value x multiplier x rush`, with
  value 5, and +1 combo. It stays alive while tapped; the 50th tap catches it fully (it is then
  caught, and gone). If it sets first it escapes, with no penalty, keeping what its taps earned.
  A tap that is in reach of another star and of the turquoise star catches the other star.
  Taps on it are subject to the same `minTapGapMs`, lockouts and `maxTaps` as every tap. Results
  report it (`caught`, `escaped`, `spawned`, and the taps it took). Balance: a fully caught
  turquoise star at a mid combo is worth about as much as a caught rainbow with its rush; state the
  numbers you land on with the bot medians.
- **Version.** Still `SIM_VERSION = 2` (it has not shipped): regenerate the version 2 golden and
  the source hash. Version 1 audits as before.
- **Plausibility.** Mashing a moving turquoise star as a person does (uneven gaps, off-centre)
  must not trip any flag; add an honest masher to the bots and a test for it. A perfectly regular
  masher may.
- **Drawing (`components/explore/star-catch-fx.ts`, `bridge.ts`, the sheep's `flare`).** Cosmic
  turquoise (the wool's turquoise, see `components/explore/star-catch-sheep.ts`), a long trail of
  sparkles, a small sparkle burst and a nudge on every tap, the count of taps shown lightly on or
  by it, a big absorb into the wool on the 50th tap. Respect the fx quality tiers and reduced
  motion.
- **HUD, callouts, live region, result.** A tap shows a small `+n` without flooding the screen or
  the screen reader (one polite announcement when it is fully caught or gets away, not 50). The
  result lists turquoise stars like the others. Copy: "turquoise star", stardust, sentence case, no
  em dashes; there is no How to play to update (slice 02 removes it).

## Acceptance criteria

1. Core tests: 50 taps catch it fully and it is gone; 49 taps then setting is an escape that keeps
   its stardust; every tap scores `5 x multiplier x rush` and builds the combo; another star under
   the same tap wins; taps on it obey gap, lockout and `maxTaps`; the server's replay equals the
   live round.
2. The version 2 golden and hash are regenerated; version 1 audits match; `determinism.check.ts`
   passes.
3. An honest masher trips no plausibility flag.
4. `pnpm lint`, `pnpm typecheck` and the Star catch tests pass.
5. Screenshots at 1440x900 and 390x844: a turquoise star in flight with its trail, mid-mash with
   its count, and the result listing it.
