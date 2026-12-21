# 09 — The round: from a tap on the sheep to a counted total

**Issue:** not filed
**Type:** AFK
**Status:** built (merged 2026-12-20; 13 live checks pass one at a time)
**Blocked by:** 06, 07, 08
**Labels:** `enhancement`, `area:explore`

## Goal

A visitor taps the sheep, presses Start, plays 60 seconds of Star catch in the real scene and
sees the server's total. This slice joins the store, the sheep, the effects and the server.

## What to build

Design: `../design/05-gameplay-ux.md` sections 1, 2 (A1, A2, B1, B2), 4, 5, 6, 7 and 9, with
the PRD's *Reconciled decisions*. The copy table of `05` section 5 is the copy.

- **Where the code goes.** `components/explore/star-catch/` for the React parts
  (`star-catch.tsx` as the one entry the overlay renders, `invite-card.tsx`, `hud.tsx`,
  `callouts.tsx`, `result-dialog.tsx`, `copy.ts`). Anything that needs an effect is a hook in
  `hooks/` (`hooks/use-star-catch.ts`: creates the store once, subscribes with
  `useSyncExternalStore`, runs the per-frame bridge to the scene while a round is on).
  `explore-experience.tsx` renders `<StarCatch … />` and hands it the scene; it gains no
  effect, and its suppressed count must not grow.
- **Invitation and How to play**: one `Popover` anchored at `scene.sheepAnchor()`,
  `side="top"`, `avoidCollisions={false}`, max height the available height with its own scroll
  (`01` section 4), cards A1 and A2. Opens 200 ms after the sheep arrives at C. Close, Escape,
  an outside tap or a tap on the sheep close it and the sheep wanders again. When the field
  would be under 220 px tall, "Turn your phone upright to play" replaces Start.
- **Starting**: Start calls the store; the page UI (header, footer, any launch strip) fades
  out and is `inert`; `scene.setRound(true)`; `scene.setFlowersPickable(false)`; the "Pick a
  flower" and "Say hello to the sheep" hidden buttons are not rendered. Countdown: "Ready" with
  `fx.beat()` at 0, 500 and 1,000 ms, then `fx.go()` and "Catch the stars" fading over 700 ms.
  The sheep goes to `aim`.
- **Playing**: a full-viewport field element takes `pointerdown` (rules of `05` section 6:
  `touch-action: none`, no selection, no context menu, primary button only) and passes it to
  `store.pointerDown`. Each frame the bridge reads `store.frame()` and tells the scene: the
  live stars at `fieldToView(starPosF())` with velocity and acceleration from `starMotionF`
  (converted to px and seconds), `fx.catchAt` then `fx.absorb` for a catch, `fx.miss` for an
  empty tap, the rainbow cue 400 ms before each rainbow spawns, `sheep.lookAt` the nearest
  star, `sheep.setCharge` (stardust over 7,000, eased), `sheep.setState("sulk")` when a rainbow
  escapes, the last-five-seconds beats. The field rectangle comes from
  `fieldRect({ vw, top, floor: scene.fieldFloor(), field })` and is re-fitted on resize.
- **HUD** (B1 phone, B2 desktop): stardust with "Best" / "New best", time with the draining
  bar (amber from 0:10), the combo chip with pips, the four rainbow pips, the "Rainbow rush x2"
  bar, Leave. Callouts: "+{n}" at the tap, and word callouts ("Gold star +{n}", "Rainbow rush
  +{n}", "Combo ×{n}", "Full combo ×5", "So close", "Got away"), DOM, pooled, at most two word
  callouts at once (`05` section 2, `04` section 3).
- **Finishing**: the field stops taking taps, `fx.finish(counts)`, the sheep cheers, "Counting
  your stardust" with the local total for at least 900 ms.
- **Result (minimal in this slice)**: the `Dialog` with the server's total, the breakdown
  rows, the rainbow line, the own-best line, Play again and Close, and the error stages
  (`start`, `rest`, `save`, `save-gone`, `refused`, `stale`). The 800 ms outside-press guard.
  Rank, rival, guest sign-in, name and leaderboard are slice 10; their places are left out,
  not stubbed.
- **Closing** from anywhere returns to `hidden`: `scene.setRound(false)`, page UI back,
  flowers pickable, sheep to `wander`, focus as `05` section 6.
- **Live region and focus** as `05` sections 5 and 6. **Reduced motion** as `05` section 7.
- **Analytics**: `star_catch_found`, `star_catch_start`, `star_catch_finish` in
  `lib/analytics/ga-events.ts` (`05` section 9); no name, email or rank in any param.

## Acceptance criteria

- [ ] Component tests (scene and store faked): the card opens only after `onSheep` and the
      arrival; Start is replaced by the upright message when `fieldRect` is `null`; each HUD
      part renders from a snapshot (combo steps, pips in all three states, rush bar, "New
      best"); Leave arms then leaves; the result shows the server's total, not the local one,
      when they differ; each error stage shows its copy and the right button; nothing in the
      page outside the card and dialogs contains "Star catch", "stardust" or "leaderboard"
      while `hidden`.
- [ ] A Playwright run against the preview at 1440x900 and 390x844: click the sheep, Start,
      then a scripted player that reads the star positions the page exposes in dev
      (`window.__starCatch`, not in production) and clicks them; at the end the dialog's total
      equals the fixture's stored score for that run and is greater than 0; the HUD total
      during play never exceeded it. Screenshots: the card, the countdown, mid-round with all
      three kinds, an absorb in flight, a rainbow rush, "Got away", the result. Return the
      paths; read every screenshot and fix what looks wrong.
- [ ] A tap on a star drawn on screen catches it: in the scripted run, at least 95% of clicks
      aimed at a star's drawn centre are catches (the drawn position and the scored position
      agree).
- [ ] During a round the header and footer are not focusable or clickable, a flower cannot be
      picked, the page does not scroll or zoom on a phone viewport, and a right-click or long
      press opens no menu.
- [ ] Closing the dialog or leaving returns the page exactly to its resting state (compare a
      screenshot with one taken before the tap, at a frozen `?hour=`; the sheep's place may
      differ).
- [ ] Reduced motion emulated: a round can be played; no hop, trail, well or count-up.
- [ ] Lint clean; `eslint-suppressions.json` unchanged; every earlier slice's tests and checks
      pass.
