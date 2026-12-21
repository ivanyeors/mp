# Star catch: gameplay UX, scoring and copy

Works inside `00-frame.md`. Read against the Explore overlay and dialogs, `login-form.tsx`,
`components/ui/dialog.tsx` and a preview shot of `/explore` (390x844 and 1440x900). Facts it
rests on: sign-up asks for an email or Google only, so an email account has no name
(`lib/auth/customer-identity.ts` fills `first_name` from Google's `full_name`, else null) and
the account area has no place to type one. `Dialog` is already a centred box from `md` up and a
bottom drawer below it. The visit-data notice (`analytics-notice-bar.tsx`, `z-40`) sits over
the island on phones.

## 1. Flow

One store field `phase`. Every transition is listed; anything not listed does nothing.

| Phase | What is on screen | Leaves by |
|---|---|---|
| `hidden` | Sheep strolls. No game UI. Page as today. | Tap sheep, or the hidden button (6) → `invited`. Page load with `?stars=1` while signed in → `claiming`. |
| `invited` | Sheep hops (300 ms), walks to the island's centre, card A1 fades in 200 ms after it arrives. Page UI stays. | Start → `starting`. How to play → `howto`. Leaderboard → `board`. Close, Escape, a tap outside the card, or a tap on the sheep → `hidden`. |
| `howto` | Same card, content swapped (150 ms cross-fade), A2. | Start → `starting`. Back → `invited`. Close, Escape, outside tap → `hidden`. |
| `starting` | Card closes. Page UI fades out (300 ms). Sky eases to night (1,200 ms). `start` action in flight. When it answers: "Ready" for 1,000 ms, then t0. | Answer → `playing` at t0 = answer + 1,000 ms. Network error or no answer in 8,000 ms → `error:start`. Rate limit → `error:rest`. Escape → `hidden`. |
| `playing` | HUD and field (B). 60,000 ms on the wall clock, no pause. "Catch the stars" fades over the first 700 ms. | t >= 60,000 → `finishing`. Leave pressed twice → `hidden`. |
| `finishing` | Field takes no more taps and dims 20%. "Counting your stardust" with the client's own total counting up for at least 900 ms. `finish` in flight. | Answer → `name` (signed in, no first name), else `result`. Network error or 10,000 ms → `error:save`. Refusal → `error:refused`. |
| `result` | Dialog, stage C1 (signed in), C2 (guest) or C3 (just placed after sign-in). Night sky held. | Play again → `starting`. Leaderboard → `board`. Close → `hidden`. |
| `board` | Dialog, stage D1. | Back (shown when opened from `result`) → `result`. Play / Play again → `starting`. Close → `hidden`. |
| `name` | Dialog, stage D2. Only when the account has no first name. | Save → `result` (placed). Not now → `result` (run kept, not on the board, with a quiet "Add your name" link back here). |
| `claiming` | Dialog with a spinner, "Placing your stardust". The `stars` param is stripped with `history.replaceState`, as `claim` and `flower` are today. | Runs moved → `name` or `result` C3. Nothing to move → `board`. Failure → `error:claim`. |
| `error:*` | Dialog, one stage per error (5). | Try again repeats the failed action. Close → `hidden`. |

Rules that cut across phases:

- **Closing at any point** goes to `hidden`: sky eases back to the visitor's own (1,200 ms), page
  UI fades in (300 ms), sheep returns to strolling, focus goes where 6 says.
- **Play again** goes straight to `starting` (no invitation card). The sky is already night.
- **Leaving mid-round**: the Leave control arms on the first press ("Press again to leave", 3,000 ms,
  the round keeps running) and leaves on the second. Nothing is sent, the round is not saved,
  and it still counts toward the start rate limit. Browser back or closing the tab: the same.
- **A tap on the sheep during a round** is outside the field. It is not recorded and is not an
  empty tap. The sheep may flick an ear. Taps on the HUD strip are the same.
- **Hidden tab**: the clock keeps running. On return the HUD shows the true time left; if the
  round ended meanwhile, `finishing` has already started. **Rotate or resize**: the field type
  stays, its mapping re-fits, taps stay in field units.
- **Server refuses a run** (`error:refused`): no accusation, no detail, Play again.
- **`?stars=1` while signed out**: ignored and stripped. The page loads as normal.
- **Result dialog guard**: for 800 ms after it opens, a press outside does not close it
  (`onPointerDownOutside` → `preventDefault`), so the last taps of a round cannot dismiss it.
- **Try again after a failed save** must work for 2 minutes after the round ends, and a repeated
  `finish` for a run that is already finished must return the stored result, not an error.

The rest of the page, by phase:

| Element | `invited`, `howto` | `starting`, `playing`, `finishing` | Dialog stages after a round |
|---|---|---|---|
| Header (logo, My account / Sign in) | stays | fades out, then `inert` + `visibility:hidden` | behind the dialog overlay, still hidden |
| Hero, countdown, claim button, Enter Mpillow, Go to home page | stay | fade out, `inert` | hidden |
| Footer links | stay | fade out, `inert` | hidden |
| Flowers | pickable | drawn, not pickable: the scene ignores flower hits and keeps the default cursor | not pickable |
| "Pick a flower" hidden button | stays | not rendered | not rendered |
| Flower float messages | as today | none start | none |
| Visit-data notice bar | stays | hidden, not dismissed | stays hidden until `hidden` |
| Sky | visitor's own | night | night, until `hidden` |
| Claim and flower dialogs | can open (they close the card) | cannot open | cannot open |

A dialog stage opened without a round (`board` from the card, `claiming`) leaves the page and
the sky as they are behind the overlay.

## 2. Layouts

Components: the invitation and How to play are one `Popover` (`components/ui/popover.tsx`)
anchored with `PopoverAnchor` to a 1 px element at the sheep's screen point (the scene gives
`sheepAnchor(): {x, y}`), `side="top"`, `sideOffset={12}`, 288 px wide
(`max-w-[calc(100vw-2rem)]`), `rounded-2xl`, not modal, no dimming. Everything after a round
(result, leaderboard, sign-in, name, errors, claiming) is **one `Dialog`** with stages, as
`ExploreClaimDialog` does: centred and `sm:max-w-sm` on desktop, the built-in bottom drawer on
phones, `data-typography-scope="app"`. No `Sheet`. The HUD is plain elements in the existing
overlay div.

**Field placement.** The sim's field rectangle is the catch area and nothing else: `tall` is 3:4,
`wide` is 2:1. It is fitted (uniform scale, contain, centred) into the region between the bottom
of the HUD strip and the floor line just above the sheep's head. Stars are drawn a little beyond
it (fade in above, burn out below) but are live only inside it, so no star is ever catchable
under the HUD or under a resting thumb. Phone 390x844: HUD strip y 47 to 131, field 390x520 at
y 131 to 651, sheep zone 651 to 810, bottom safe area 34. Desktop 1440x900: HUD strip y 0 to 88,
field 1104x552 at x 168 to 1272, y 88 to 640, island below. Small phone 375x667: field 355x473.

```
A1 invited (phone)                    A2 howto (same card)
+--------------------------------+    +--------------------------------+
| (logo)                 Sign in |    | (logo)                 Sign in |
|   page UI stays as it is       |    |  +--------------------------+  |
|                                |    |  | How to play           (x)|  |
|  +--------------------------+  |    |  | Tap or click a falling.. |  |
|  | Star catch            (x)|  |    |  | Catches in a row build.. |  |
|  | Help the sheep catch     |  |    |  | A tap on empty sky ...   |  |
|  | falling stars. One round |  |    |  | You have 60 seconds ...  |  |
|  | takes 60 seconds.        |  |    |  | ------------------------ |  |
|  | Your best: 3,840 stardust|  |    |  | (star)  Star          10 |  |
|  | [         Start        ] |  |    |  | (gold)  Gold star     50 |  |
|  | How to play  Leaderboard |  |    |  | (rainb) Rainbow      150 |  |
|  +------------v-------------+  |    |  | [ Back ] [    Start    ] |  |
|            [sheep]             |    |  +------------v-------------+  |
|   ~~~~~~~ island ~~~~~~~       |    |            [sheep]             |
+--------------------------------+    +--------------------------------+
"Your best" shows only when there is one. Desktop: the same 288 px card above the sheep.

B1 playing (phone 390x844)            B2 playing (desktop 1440x900)
+--------------------------------+    +----------------------------------------------+
| safe area 47                   |    |  1,240      0:42      ×3 ###----      (x)   |
| 1,240        0:42          (x) |    |  Stardust   Best 3,840  (o)(o)( )( )        |
| Stardust   ==========------    |    |  ======================------------         |
| ×3 ###----        (o)(o)( )( ) |    |    +----------------------------------+     |
+- field top 131 ----------------+    |    |  *         *      ~~~~~>         |     |
|   *             *              |    |    |      *        +20        *       |     |
|        *    ~~~~~>  So close   |    |    |  *       Rainbow rush      *     |     |
|  *          +20        *       |    |    +---------- floor 640 -------------+     |
|        Rainbow rush ×2 =====-  |    |               [sheep] island                 |
+- floor 651 --------------------+    +----------------------------------------------+
|            [sheep]             |    Desktop HUD is one centred row, 640 px wide, top 24.
|   ~~~~~~~ island ~~~~~~~       |    Leave (x) is top right, 44x44, in both.
| safe area 34                   |
+--------------------------------+
```

HUD parts (all `pointer-events-none` except Leave; white text, `text-shadow: 0 1px 14px
rgba(6,10,36,0.6)`; numbers `tabular-nums`):

- **Stardust**: top left, 28 px semibold, label "Stardust" 11 px under it. Under the label, when
  the player has a best: "Best 3,840", which becomes "New best" the moment it is passed.
- **Time**: top centre, "0:42", 20 px. A 3 px bar under the top row drains left to right. From
  0:10 the numerals and bar turn `#ffd76a`.
- **Combo**: second row left, a chip (`bg-white/12 border-white/30 rounded-full h-7 px-3`) with
  "×3" and pips for progress to the next step. At ×5 the pips are full and the chip is `#5eead4`.
- **Rainbow pips**: second row right, four 12 px rings. Pending: hollow white 40%. Caught: filled
  with the rainbow gradient. Got away: hollow `#8792a8` with a diagonal stroke. They stay to the
  end of the round.
- **Rainbow rush**: a 160 px bar centred at the bottom edge of the field, "Rainbow rush ×2",
  draining over 6,000 ms, `#5eead4`. The stardust number glows the same colour while it runs.
- **Callouts**: "+20" at the tap point (14 px, 600 ms); word callouts (5) 16 px semibold in a chip
  `bg-[rgba(13,27,51,0.72)] text-white rounded-full px-3 py-1`, 1,200 ms, at the star's last
  position, clamped inside the field. At most 2 word callouts at once; a newer one replaces the oldest.
- **Leave**: 44x44, 8 px from the top-right safe area, the only focusable control in a round.

```
C1 result, signed in (phone drawer)   C2 result, guest (phone drawer, scrolls)
+--------------------------------+    +--------------------------------+
|             ====               |    |             ====               |
| Round over                     |    | Round over                     |
| 3,840 stardust                 |    | 1,230 stardust                 |
| 310 short of your best of 4,150|    | 3 rainbow stars got away, and  |
| ------------------------------ |    | about 640 stardust with them.  |
| Stars            61 of 77      |    | Stars 44 of 76  Gold 1 of 5    |
| Gold stars        3 of 5       |    | ------------------------------ |
| Rainbow stars     2 of 4       |    | Put 1,230 stardust on the      |
| Best combo       41 in a row   |    | leaderboard                    |
| Steady aim          +400       |    | That round would be 14th this  |
| ------------------------------ |    | week. Sign in or create your.. |
| 2 rainbow stars got away, and  |    | [   Continue with Google     ] |
| about 1,240 stardust with them.|    | ------------- or ------------- |
| 12th this week. 160 more       |    | Email [______________________] |
| stardust passes Mei T.         |    | [ Email me a sign-in code    ] |
| Shown as Ivan Y.               |    | [x] marketing box (house form) |
| [ Play again ] [ Leaderboard ] |    | Tip: enter the 6-digit code .. |
+--------------------------------+    | [ Play again ] [ Leaderboard ] |
                                      +--------------------------------+
D1 leaderboard                        D2 name step
+--------------------------------+    +--------------------------------+
|             ====               |    |             ====               |
| Leaderboard                    |    | What name goes on the          |
| Best round per player.         |    | leaderboard?                   |
| [ This week ] [ All time ]     |    | We show your first name and the|
|  1  Mei T.              9,420  |    | first letter of your last name.|
|  2  Arjun K.            8,810  |    | This also saves the name to    |
|  3  Priya N.            7,160  |    | your account.                  |
|  ...        (list scrolls)     |    | First name [_________________] |
| 20  Wei L.              2,040  |    | Last name  [_________________] |
| ------------------------------ |    | Shown as Ivan Y.               |
| 47  You, Ivan Y.        1,370  |    | [ Save and join the leaderboard]|
| 160 more stardust passes Sam O.|    |            Not now             |
| A new week starts every Monday.|    +--------------------------------+
| [ Play again ]        [ Back ] |
+--------------------------------+
```

- Result: total is `text-4xl font-semibold tabular-nums`, counts up over 900 ms. The breakdown is
  a `divide-y rounded-lg border text-sm` list like the gifts list in the claim dialog; bonus rows
  show only when earned. Order below it: rainbow line, own-best line, rank and rival line, "Shown as".
  C3 (placed after sign-in) is C1 with the eyebrow "Your stardust is on the leaderboard".
- Guest: the sign-in block is `LoginForm audience="customer" nextPath="/{lang}/explore?stars=1"
  submitLabel="Email me a sign-in code"`, the same props as the flower dialog (house marketing box
  included). Play again and Leaderboard stay below it, so signing in is never a wall.
- Leaderboard: `Tabs` (default variant), triggers `min-h-11`. Rows are 44 px, rank right-aligned
  in a 28 px column, name truncates, stardust right. Places 1 to 3 carry a 14 px filled star in
  `#ffd76a`, `#c9d3e6`, `#e0a57a`. The player's row inside the top 20 gets `bg-muted font-medium`
  and "(You)". Outside it, their row is pinned under the list (`sticky bottom-0 bg-background
  border-t`) with their real rank. A guest's pinned row has no rank: "Your best: 1,230 stardust.
  Sign in to take 14th place." Tab choice is remembered for the page visit; default This week.
- Desktop: every dialog stage is the same content in the centred box; C2 uses `sm:max-w-md`.

## 3. Scoring (sim version 1)

All times are integer ms from t0, all draws from the seeded PRNG, all positions integer field
units. Pixel sizes are CSS px on a 390-wide phone, where the `tall` field is 390 px wide; the
engineer converts. Nothing here reads the frame rate, the device or the clock.

| Rule | Value | Why |
|---|---|---|
| Round | 60,000 ms | Long enough for four rainbows and a full combo, short enough to go again. |
| `star` spawns | First at 800. Next gap = `1000 - floor(t / 125) + j`, `j` in -100..99. A star spawns only if `t + life <= 60000`. 75 to 79 a round. | One a second at the start, two a second at the end: easy, then busy. |
| `star` path, life | Straight line, top edge to bottom edge, start x in 8%..92% of width, drift within 12% of width. `life = 2800 - floor(t / 100)` (2,800 → 2,220 ms; 186 → 234 px/s). | Slow enough to tap without leading. |
| `star` hit radius | 44 px (`tall`: 11.3% of field width; `wide`: 7.2% of field height, 40 px at 1440x900) | Twice the drawn star: a clean tap always lands. |
| `gold` spawns | 5: one at a seeded time in each of [6000,16000) [16000,26000) [26000,36000) [36000,46000) [46000,56000). | Rare, but one is always coming. |
| `gold` path, life, radius | Quadratic Bézier top to bottom, control point up to 25% of width to one side. Life 1,700 ms (about 306 px/s). Radius 36 px (`wide`: 32 px). | Needs a look and a lead, still fair. |
| `rainbow` spawns | 4: one in each of [12000,20000) [25000,33000) [38000,46000) [51000,53500). | None before 12 s so the first round opens gently; the last is always inside the final 10 s. |
| `rainbow` path, life, radius | Shallow quadratic Bézier going down and across, chord 1.1 x the field's short side, wholly inside the field. Life 1,100 ms (about 390 px/s). Radius 30 px (`wide`: 28 px). The client twinkles the start point for 400 ms before the spawn time (drawing only). | A 150 ms window: hard, readable, never random. |
| Tap resolution | A tap catches at most one live star whose centre at that ms is within its radius: `rainbow` before `gold` before `star`, then nearest, then lowest spawn index. | One tap, one star. |
| Near miss | A tap that catches nothing but lies within 60 px (2 x radius) of a live rainbow is a near miss: no effect on anything. Counted per rainbow for the callout. | Trying for a rainbow must never cost the combo. |
| Empty tap | Any other tap inside the field that catches nothing. Combo drops to the bottom of the step below (see ladder). Taps in the next 250 ms are ignored outright (not caught, not empty). | Mashing the screen gets nothing; one slip costs one step, not everything. |
| Combo | +1 per catch. Steps at 5, 12, 21, 32 → ×2, ×3, ×4, ×5 (cap). Empty tap: ×1 or ×2 → 0; ×3 → 5; ×4 → 12; ×5 → 21. | The first step comes within about 6 s; the top one takes real care. |
| What does not break a combo | A star, gold or rainbow leaving uncaught; a near miss; an ignored tap. | Stardust should be easy. The rainbow's cost is what you did not get. |
| Stardust per catch | `base x multiplier(combo after this catch) x (2 if t < rushUntil)`. Base: `star` 10, `gold` 50, `rainbow` 150. | Readable numbers: +10 to +100 for a star, up to +1,500 for a rainbow. |
| Gold reward | Its stardust, and the combo jumps to the next step (0 → 5, 7 → 12, 15 → 21, 25 → 32; at ×5 just +1). | Felt at once: the wool brightens a whole step. |
| Rainbow reward | Its stardust (the rush test uses the state before this catch), then `rushUntil = t + 6000`: every catch counts double. A rush already running restarts; it never stacks. | A big number and six loud seconds. Missing it is seeing neither. |
| Round end | Taps at t >= 60000 are ignored. Stars still live at 60000 are neither caught nor escaped. | Clean edge for client and server. |
| Steady aim bonus | If catches >= 20: `20 x max(0, floor(100 x catches / (catches + emptyTaps)) - 60)`, so 0 to 800. | Rewards aim, gives nothing to mashing. |
| Rainbow sweep bonus | All 4 rainbows caught: +1,000. | The fourth rainbow is worth more than the first: the last 10 s matter. |
| Total | Catches + steady aim + sweep. Always a multiple of 10. | |
| Rainbow loss (for the result) | For each escaped rainbow: `150 x multiplier(combo at its end time)` + the stardust of every catch in the next 6,000 ms that was not already doubled. Summed; +1,000 when exactly one escaped (the sweep it would have completed). Computed by the sim. | An honest "what it would have added", same play assumed. |
| Board order | Higher total first; ties go to the earlier finish. | |

One board for both fields: lives, counts and bonuses are identical; `wide` radii are a little
smaller because a mouse is more exact than a finger.

**Typical totals** (a rough model of these rules, 3,000 rounds per profile; re-run on the real sim):

| Player | Catches | Rainbows | Usual total | Median |
|---|---|---|---|---|
| Mashing the screen | 18 of 86 | 0 | 150 to 360 | 220 |
| First round (55% of stars, an empty tap in five) | 41 | 0 or 1 | 430 to 990 | 650 |
| Second or third round | 53 | 0 to 2 | 970 to 2,020 | 1,370 |
| Good (85% of stars, about 2 of 4 rainbows, ×5 for a while) | 69 | 1 to 3 | 2,500 to 5,800 | 3,800 |
| Very good (93%, 2 or 3 rainbows) | 78 | 2 to 4 | 5,300 to 9,600 | 7,200 |
| Near perfect (98%, most rainbows) | 84 | 3 or 4 | 7,900 to 11,400 | 10,300 |
| Flawless (everything, no empty tap) | all | 4 | 10,300 to 12,800 by seed | 11,400 |

No common maximum: star counts and timing differ by seed, so flawless rounds spread over about
2,500 stardust. A flawless round that ignores rainbows makes about 5,300, so more than half the
top of the board is rainbows. A first-timer's four lost rainbows are worth about 820, more than
the 650 they made: that is the line their result card shows.

## 4. The feel of a miss

During play, when a rainbow leaves uncaught:

1. Its trail loses colour over 300 ms as it burns out (grey `#8792a8`). No sound cue, no shake.
2. One callout at its last position: **"Got away"**, 1,200 ms. If the player tapped within the
   near-miss radius, they already saw **"So close"** at the tap; then "Got away" is not shown
   for that star. Never both, never anything about the player.
3. Its pip in the HUD turns to the hollow grey ring and stays that way to the end.
4. Nothing else changes: no rush bar, no glow. The six quiet seconds are the cost.

On the result card the loss is made exact, in this order, each line only when true:

- "2 rainbow stars got away, and about 1,240 stardust with them." (the sim's rainbow loss)
- "310 short of your best of 4,150." (all-time personal best)
- "12th this week. 160 more stardust passes Mei T." (their best this week against the name above)
- With 3 of 4: "1 rainbow star got away, and about 2,200 stardust with it." (its own value, the
  rush and the 1,000 sweep it would have completed are all in that number).

Retention hooks, and the only places they show:

| Hook | Where |
|---|---|
| Near miss | "So close" and "Got away" in the round; the grey pip; the rainbow line on the result. |
| Personal best | "Your best" on the invitation card; "Best 3,840" then "New best" in the HUD; the own-best line on the result. |
| Next rival | The rank and rival line on the result; the pinned row on the leaderboard; "would be 14th" for a guest. |
| Weekly reset | The This week tab and its note "A new week starts every Monday at 00:00, Singapore time." |

Not used: notifications, emails, streaks, timers that are not real, limits on rounds beyond the
rate limit, anything bought. Every number shown is computed from real rounds.

## 5. Copy

Sentence case, no em dashes, one exclamation mark in the whole set (`result.best`). `{n}` are
numbers formatted `en-SG`; `{place}` is an ordinal ("1st", "2nd", "3rd", "14th", "21st").

| Id | Text |
|---|---|
| `sheep.button` (hidden button's accessible name and text) | Say hello to the sheep |
| `invite.title` | Star catch |
| `invite.body` | Help the sheep catch falling stars. One round takes 60 seconds. |
| `invite.best` | Your best: {n} stardust |
| `invite.start` / `invite.howto` / `invite.board` / `invite.close` (aria) | Start / How to play / Leaderboard / Close |
| `invite.sr` (visually hidden, in the card) | Star catch is played by tapping or clicking. How to play and the leaderboard are open to everyone. |
| `howto.title` | How to play |
| `howto.1` | Tap or click a falling star to catch it. |
| `howto.2` | Catches in a row build a combo, up to ×5 stardust. |
| `howto.3` | A tap on empty sky drops the combo one step. |
| `howto.4` | You have 60 seconds. Stars that fall past cost nothing. |
| `howto.star` | Star. 10 stardust. Plenty of them. |
| `howto.gold` | Gold star. 50 stardust, and the combo jumps a step. Rare. |
| `howto.rainbow` | Rainbow shooting star. 150 stardust, then every catch counts double for 6 seconds. Fast. Four a round. |
| `howto.back` / `howto.start` / `start.ready` / `start.go` | Back / Start / Ready / Catch the stars |
| `hud.stardust` / `hud.best` / `hud.newbest` | Stardust / Best {n} / New best |
| `hud.time` (aria-label of the timer) / `hud.combo` (aria-label of the chip) | Time left / Combo ×{n} |
| `hud.rush` | Rainbow rush ×2 |
| `hud.leave` (aria) / `hud.leave.armed` | Leave the round / Press again to leave |
| `call.catch` / `call.gold` / `call.rainbow` | +{n} / Gold star +{n} / Rainbow rush +{n} |
| `call.combo` (at 5, 12, 21) / `call.combo.top` (at 32) | Combo ×{n} / Full combo ×5 |
| `call.near` / `call.away` | So close / Got away |
| `finish.counting` | Counting your stardust |
| `result.eyebrow` / `result.eyebrow.placed` | Round over / Your stardust is on the leaderboard |
| `result.total` | {n} stardust |
| `result.best` | A new personal best! |
| `result.first` (first finished round) | Your first round. This is the one to beat. |
| `result.short` | {n} short of your best of {n}. |
| `result.zero` (total 0) | The stars were quick tonight. Tap one as it falls and it is yours. |
| `result.rows` | Stars / Gold stars / Rainbow stars ("{n} of {n}"), Best combo ("{n} in a row"), Steady aim ("+{n}"), Rainbow sweep ("+1,000") |
| `result.away.one` / `result.away.many` | 1 rainbow star got away, and about {n} stardust with it. / {n} rainbow stars got away, and about {n} stardust with them. |
| `result.sweep` | All 4 rainbow stars caught. |
| `result.rank` (outside the top 20) / `result.top20` (4th to 20th) | {place} this week. / {place} this week, in the top 20. |
| `result.top3` (2nd / 3rd) | 2nd this week. One name above you. / 3rd this week. Two names above you. |
| `result.lead` (1st) | You lead the leaderboard this week. |
| `result.rival` (this round is their best this week) / `result.rival.best` (it is not) | {n} more stardust passes {name}. / {n} more than your best passes {name}. |
| `result.shown` | Shown as {name}. |
| `result.addname` | Add your name to join the leaderboard |
| `result.notcustomer` (signed in, not a Customer) | Staff and partner accounts are not on the leaderboard. |
| `result.again` / `result.board` / close (drawer handle, corner x) | Play again / Leaderboard / Close |
| `guest.title` | Put {n} stardust on the leaderboard |
| `guest.body` | That round would be {place} this week. Sign in or create your account to save it under your name. You will be shown by your first name and the first letter of your last name. |
| `guest.tip` | Tip: enter the 6-digit code on this screen, so this round comes with you. |
| `guest.kept` | This round is kept on this browser for 7 days. |
| `claim.working` / `claim.lower` | Placing your stardust / Your account already has a better round: {n} stardust. |
| `board.title` / `board.desc` / `board.week` / `board.all` | Leaderboard / Best round per player. / This week / All time |
| `board.cols` (visually hidden headers) / `board.you` / `board.pinned` | Place, Name, Stardust / (You) / You, {name} |
| `board.note.week` | A new week starts every Monday at 00:00, Singapore time. |
| `board.empty.week` / `board.empty.all` | No one is on the leaderboard yet this week. The first round takes the top place. / No one is on the leaderboard yet. The first round takes the top place. |
| `board.guest` | Your best: {n} stardust. Sign in to take {place} place. |
| `board.noround` | Play a round to join the leaderboard. |
| `board.play` / `board.back` | Play (Play again after a round) / Back |
| `name.title` | What name goes on the leaderboard? |
| `name.body` | We show your first name and the first letter of your last name. This also saves the name to your account. |
| `name.first` / `name.last` / `name.save` / `name.skip` | First name / Last name / Save and join the leaderboard / Not now |
| `name.invalid` / `name.failed` | Use letters only, up to 30. / That did not save. Try again. |
| `error.start` title, body | The round could not start. / Check your connection and try again. |
| `error.rest` title, body | Time for a short rest. / That was a lot of rounds in a row. Try again in a few minutes. |
| `error.save` title, body | Your stardust is not saved yet. / The round is still on this screen. Check your connection and try again. |
| `error.save.gone` title, body (after 2 minutes) | This round can no longer be saved. / Too much time went by. Your next round saves as usual. |
| `error.refused` title, body | That round could not be counted. / Something did not add up on our side, so it is not on the leaderboard. Your next round starts fresh. |
| `error.claim` title, body | Your round is not on your account yet. / It is still kept on this browser. Try again. |
| `error.board` | The leaderboard did not load. |
| `error.retry` / `error.again` / `error.close` | Try again / Play again / Back to the view |

Screen-reader announcements: one visually hidden `aria-live="polite"` region owned by the game.
Catches, combo steps and gold are **not** announced. The HUD numbers are `aria-hidden`.

| When | Announced |
|---|---|
| `starting`, on the server's answer | Star catch is starting. 60 seconds. |
| t = 30,000 | 30 seconds left. {n} stardust. |
| t = 50,000 | 10 seconds left. |
| Rainbow caught / rainbow got away (4 a round at most) | Rainbow rush. / A rainbow star got away. |
| t = 60,000 | Time. Counting your stardust. |
| Result | Not through the live region: the dialog's title ("{n} stardust") and description (the status line) are read when focus moves in. |
| Errors | `role="alert"` on the error body inside the dialog. |

## 6. Keyboard and assistive play

- **Reaching it**: a second visually hidden button directly after "Pick a flower" in the DOM,
  same classes, shown on focus at `bottom-28 right-5`: "Say hello to the sheep". Activating it is
  the same as tapping the sheep. It is not rendered outside `hidden`. The sheep itself shows the
  pointer cursor on hover, as the flowers do, and nothing else.
- **Playing by keyboard: not in version 1.** A key that aims for you would beat every pointer
  player, and a moving crosshair is a second input system to test. Keyboard and screen-reader
  users get the invitation, How to play and the full leaderboard, and `invite.sr` says so. Start
  still works for anyone who has a pointer as well.
- **Focus**: `invited` → the Start button (card is `role="dialog"`, labelled by its title, not
  modal). Tab order: Start, How to play, Leaderboard, Close. `howto` → its heading
  (`tabIndex={-1}`), then Back, Start. `starting`/`playing` → the field element
  (`tabIndex={-1}`, `aria-label="Star catch, round in progress"`); Leave is the only tab stop.
  Dialog stages → the title (`onOpenAutoFocus`, `tabIndex={-1}`), never Play again, so a stray
  Enter cannot start a round. Board → Back returns focus to the Leaderboard button.
- **Focus return on close** (`onCloseAutoFocus`): to "Say hello to the sheep" when the game was
  opened from it, otherwise to `document.body`.
- **Escape**: closes the card (`invited`, `howto`); cancels `starting`; in `playing` it presses
  Leave (first press arms, second leaves); closes any dialog stage except during the 800 ms guard.
- **Touch targets**: every control at least 44x44 (`Button size="lg"` is `max-md:min-h-11`; card
  text buttons and tab triggers get `min-h-11`; Leave and Close are 44x44). Leaderboard rows are
  not controls.
- **The field element** covers the viewport during `starting` to `finishing` and carries:
  `touch-action: none` (no scroll, pinch or double-tap zoom), `user-select: none` and
  `-webkit-user-select: none`, `-webkit-touch-callout: none`, `-webkit-tap-highlight-color:
  transparent`; `onPointerDown` records the tap (not `click`: no delay, each finger counts;
  mouse only when `button === 0`) and calls `preventDefault()`; `onContextMenu` and `onDragStart`
  call `preventDefault()` (long-press menu, right click, image drag). Callouts and HUD are
  `pointer-events-none`. `main` is already `fixed inset-0 overflow-hidden`; add
  `overscroll-behavior: none` for the phase.

## 7. Reduced motion

- `invited`: the sheep cross-fades to the centre (300 ms); the card fades, no slide.
- `starting`: the sky cross-fades in 300 ms; "Ready" and "Catch the stars" appear and go without scaling.
- `playing`: stars still fall (that is the game). Trails, warp and shake are short fades (frame, 8).
  Callouts fade in place for 1,200 ms without drifting. The combo chip changes value without a
  bounce or shake. The rush bar still drains (it is information); the stardust glow is steady, not pulsing.
- `finishing` and result: the total is shown at once, no count-up; `finishing` still lasts at
  least 900 ms so the dialog does not land under a moving finger.
- Dialog and drawer use their own house transitions; the 800 ms outside-press guard stays.

## 8. "Step into Explore" on the account home

- **Where**: in `components/account/home/account-home.tsx`, a new `<section data-tile="explore">`
  directly after the `#orders-visits` section and before `#settings`: the last thing above the
  settings line, after everything useful. `max-lg:order-10`; settings moves to `max-lg:order-11`.
  No anchor chip in the top bar.
- **Layout**: lift the inner `Link` card of `components/sections/landing/explore-section.tsx`
  into a shared card with `size: "landing" | "small"`. Small: full-bleed image
  (`/images/landing/explore-scenery.webp`, `object-cover object-[center_74%]`) under a gradient
  `from-[#1b1d45]/85 via-[#1b1d45]/40 to-transparent` left to right; `min-h-28` (112 px),
  `rounded-2xl border`, `p-5 sm:p-6`; title `text-lg font-semibold text-white`, body
  `text-sm text-white/85 max-w-xs`; at the right, vertically centred, a `size-11 rounded-full
  bg-white text-[#1b1d45]` chip with `ArrowRight` (`aria-hidden`), no labelled pill. The whole
  card is one link to `/{lang}/explore`; the image scale-on-hover and focus ring are the landing card's.
- **Copy** (passes `components/account/home/copy.check.ts`; says nothing of the sheep or stars):
  title "Step into Explore"; body "A quiet island by the sea. The sky there follows yours."; image
  `alt=""`.

## 9. Analytics

House pattern: `trackGaEvent` in `lib/analytics/ga-events.ts`, a typed `GaEvent` union (four
shop events today). Add five members; no name, email or rank ever goes in a param.

| Event | When | Params |
|---|---|---|
| `star_catch_found` | `hidden` → `invited`, once per page load | `entry`: "sheep" or "keyboard" |
| `star_catch_start` | `playing` begins | `signed_in`, `field`, `round` (1, 2, 3… this page load) |
| `star_catch_finish` | the server's result arrives | `stardust`, `rainbows` (0 to 4), `personal_best`, `signed_in` |
| `star_catch_sign_in` | the guest presses either sign-in button (`LoginForm onStart`) | `stardust` |
| `star_catch_placed` | a guest's round reaches their account, or a name is saved | `via`: "sign_in" or "name" |

Rounds left early are `start` minus `finish`; replays are `round` > 1.

## What this spec needs from the others

- Scene: `sheepAnchor()` screen point; flower hits off during a round; pointer cursor over the sheep.
- Server: `start` returns the player's best (or null). `finish` returns the sim's result (total,
  caught and spawned per kind, best combo, accuracy, steady aim, sweep, rainbow loss) plus `best
  {before, isNew}`, `week {rank, above {name, stardust}}`, `wouldRank` for a guest, `shownAs`,
  `needsName`, `onBoard`. Deadline allows answer + 1,000 ms before t0 and 2 minutes of retries
  after the end; a repeated `finish` returns the stored result. Guest runs kept 7 days. A
  Customer with no first name is left off the board. A name action that fills `first_name` and
  `last_name` only when empty (letters, spaces, hyphens, apostrophes; 1 to 30).

Open question: a player whose account has a name goes on the board without being asked (frame,
decision 5), told only by "Shown as Ivan Y.". Recommended: add a quiet "Hide me from the
leaderboard" link under the leaderboard, which needs one stored flag per Customer. Yes or no?

Open question: a name typed at the name step is public at once and nobody reviews it. Accept
that (letters only, 30 at most, Staff can change a Customer's name), or hold typed names for a
Staff look before they show?
