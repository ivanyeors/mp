# Changes of 19 Dec 2026 (owner)

The owner approved the point values and the seven several-people rules. Two changes and one addition:

1. **One wash day for every pillow.** Nobody washes on different dates. The care calendar has one schedule for the whole account, not one lane or one weekday per person.
2. **Points for reviews.** Points come for a review on mpillow.com, and also for sharing it on Google (the owner chose this after being told about Google's policy). The risk note stays in NOTES, not on the customer's page.
3. **Staff check every review before it shows** on the shop and on the Premium Mpillow, Basic Mpillow and Mbolster pages. The code for this is a separate track; the mockups only show the customer's side.

## Wash schedule (both pages)

- Wash day: **Fridays** (set in Settings, one day for the account).
- Cover sheets: **every Friday**. Pillow cases: **monthly, on the third Friday** (20 Nov, 18 Dec, 15 Jan, 19 Feb). Whole pillow: **once a year, all pillows together, Fri 20 Aug 2027**.
- One tick covers every pillow due. Points stay **per pillow** (+1 sheets, +2 case, +5 whole, each pillow). There is no "One at a time", no "Mark both done", no per-person lane, no "Fridays for everyone" offer and no "Keep each pillow's own day".
- A bolster has no wash dates.
- Data: `calOne(n, whoAll)` in `a-work/shared.js`. Put `caseRowNov` into `caseRow[0]` (Mum's case on Fri 20 Nov, +2; the other pillows arrived that day). The 20 Nov sheets cell is done +1 (Mum's only); there is no "Arrived" cell any more, so mention the arrival in the caption or row label instead.
- Today is Fri 18 Dec: sheets **and** cases are both due today. 11 Dec moved on.

## Final design (You Premium M arrived Fri 20 Nov, Mum Basic S since 18 Aug, Jamie Mbolster): 2 pillows

- Sheets tick = **+2**, case tick = **+4**, whole = **+10** (both pillows).
- Usable 344 = 279 (MP-10217) + 30 naming + **35 activities** = earlier **+32** + shown past **+3** (sleep 14–16 Dec).
- Earlier: **"25 earlier activities · +32 points · since 17 Nov"** = 4 care ticks (20 Nov sheets +1, 20 Nov case +2, 27 Nov +2, 4 Dec +2) + November complete +5 + 20 nights of sleep (+20).
- Remove the past row "16 Dec · Washed the cover sheets · Mum's pillow".
- This month (December): **+18** = care **+2** + sleep **+16**. **"1 of 4 washes"**, **"+2 so far"**, progress 25%, **"Tick all 4 for +5 more"**. Mini rows: "Care, every pillow +2", "Sleep, 16 nights logged +16". The Points tile line becomes "+18 points from activities this month".
- Up next (hero pill): "Wash the cover sheets · Your pillow and Mum's" **+2**, Mark done.
- Today card: "Wash the cover sheets · Your pillow and Mum's · weekly" +2 (primary Mark done); "Wash the pillow cases · Your pillow and Mum's · monthly" +4 (Mark done); "Log last night's sleep" +1.
- Remove "20 Dec · Sun · Wash the pillow case · your first monthly wash". Replace "22 & 25 Dec" with **"25 DEC · FRI · Wash the cover sheets · Your pillow and Mum's" +2**.
- Later in 2027: "18 AUG · Fresh case or protector for Mum's pillow · in its window" +50 bonus (shop); **"20 AUG · FRI · Whole wash, both pillows · once a year, together" +10** (care); "20 NOV · Your yearly check-up · +50 when you attend, fee S$[FEE] paid in person at your visit" +50 (visits). Remove the old "+55 in all" rows.
- Filter counts change; re-measure and report them.
- Calendar: one strip, no You/Mum toggle. Row labels "Cover sheets · Weekly, Fridays · +1 each pillow", "Pillow cases · Monthly, third Friday · +2 each", "Whole pillow · Yearly, together · +5 each · Next: Fri 20 Aug 2027". A line above or below: "Covers your pillow and Mum's. Jamie's Mbolster has no wash dates." Phone: the December month grid with no toggle; Fridays marked, done cells "+2", 18 Dec due (sheets and case), 25 Dec up.
- Ways to earn: "+1 each pillow" style wording stays. Add two rows: **"Review a pillow or bolster you bought · On mpillow.com, whatever the stars · once per product" +100** and **"Share your review on Google · Once, whatever the stars" +50**. How points work: add "Review points land once our team has checked the review, whatever the stars."

## Several people (You Premium M, Mum Basic S, Dad Premium M, Jamie Mbolster): 3 pillows

- Sheets tick = **+3**, case = **+6**, whole = **+15**.
- Usable 344 = 279 + 40 naming + **25 activities** = earlier **+22** + shown **+3** (sleep 14–16).
- Earlier: **"13 earlier activities · +22 points · since 17 Nov"** = 4 care ticks (+1, +2, +3, +3) + November complete +5 + 8 nights (+8).
- December: **+14** = care **+3** + sleep **+11**. **"1 of 4 washes"**, "Tick all 4 for +5 more".
- Care rows carry `p: "you mum dad"` (they show for You, Mum and Dad, hidden for Jamie) and read "Everyone's pillows" / "You, Mum and Dad". Up next: one row for All/You/Mum/Dad: "Wash the cover sheets · You, Mum and Dad · weekly" +3, Mark done. Jamie keeps "Nothing to do for Jamie".
- Today card: sheets +3 (primary), cases +6, log sleep +1 (you), book Dad's complimentary re-adjustment +50 (dad). Heads: Everyone "4 things you can do now"; You "3 things for you"; Mum "2 things for Mum"; Dad "3 things for Dad".
- Timeline: remove Mum's 16 Dec row, the 20 Dec Sun case row and the 22 Dec Mum row. "25 DEC · FRI · Wash the cover sheets · You, Mum and Dad" +3. Later: "18 AUG · Fresh case or protector for Mum's pillow" +50 bonus (shop, mum); "20 AUG · FRI · Whole wash, every pillow · once a year, together" +15 (care, you mum dad); "20 NOV · SAT · Yearly check-up · your and Dad's pillows · +50 when you attend, fee S$[FEE] paid in person at your visit" +50 (visits, you dad).
- Calendar (desktop): one strip like the Final, with a "Covers" line: avatars + "Your, Mum's and Dad's pillows · Jamie's Mbolster has no wash dates". Remove the wash-day offer card. Remove the per-person "N due" counts from the Today column; use "2 due". The Showing row does not narrow the calendar (it's one schedule); when Jamie is chosen, show the existing "Nothing on Jamie's calendar" empty state instead of the strip.
- Phone: replace the person-dot month grid with the plain month grid (done "+3", due 18, up 25), and a "Due soon" list of one row per wash (no person split).
- States board: the "Wash day" settings card becomes one choice: a row of day chips Mon–Sun with Fri selected, the line "Every pillow on the account is washed on this day. Pillow cases fall on the third one each month." No per-person options. Remove anything else on that board that splits washes by person.
- Ways to earn and How points work: same review rows as the Final.

## Reviews on the account page (both pages)

- A timeline row (k "shop", today or just after the Today card): **"Review your Premium Mpillow"** · meta "You've slept on it 4 weeks · shows on the Premium Mpillow page once our team has checked it" · badge +100 · button "Write a review". On Several people, tag it to You and Dad (p "you dad"): it is once per product, not per person.
- Nothing else about reviews on the page. The full flow is a separate board (below).

## Copy rules (unchanged)

Never "Sleeper", member, profile, household, tier, level, status, rewards, wallet, cashback, expiry wording, refund, money-back, guarantee, returns, readjust, health claims, score, streak, missed, overdue, game, Money Pillow, he/she/his/her. Brand: Mpillow; products Premium Mpillow, Basic Mpillow, Mbolster (as in CONTEXT.md). Fee: "fee S$[FEE], paid in person at your visit". All figures sample data.
