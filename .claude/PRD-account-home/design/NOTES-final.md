# Final account home: Bento + Pillow year

**Updated 19 Dec 2026:** point values changed by the owner (sheets +1, case +2, whole +5, month complete +5); the sample figures were recomputed. Jamie's Mbolster on phone is no longer drawn (a bolster is tied by name only); its card shows the fillings warranty instead.

**Updated 19 Dec 2026, later:** the owner approved the point values and asked for **one wash day for every pillow**, since nobody washes on different dates. The You / Mum calendar toggle is gone: one schedule covers your pillow and Mum's. Cover sheets every Friday, pillow cases on the third Friday of each month, the whole pillow once a year for both pillows together (next Fri 20 Aug 2027). One tick covers every pillow due, and points stay per pillow, so a sheets tick is +2 and a cases tick +4. Two review rows were added: a review on mpillow.com +100 (once per product, whatever the stars, paid once our team has checked it) and sharing it on Google +50 (once, whatever the stars). The review flow itself is on its own board, `designs/reviews/flow.html`.

Dark Bento home merged with Design B's timeline and care calendar. Activities now earn points.
Static mockups: one `<style>` block each, no JS, no network, local Figtree. All figures are sample data
(Mpillow Singapore, today Fri 18 Dec 2026, order MP-10482 delivered Fri 20 Nov 2026).

Files: `desktop.html` / `desktop.png` (1440, fluid, 2x), `phone.html` / `phone.png` (390, 2x).
The generators are in `/tmp/claude-0/s/941555185508/scratchpad/a-work/` (`final-desktop.js`, `final-phone.js`, `shared.js`, `lib.js`).

## Reviews (19 Dec)

The owner asked for the review feature on the Final design too. The look and copy come from `designs/reviews/flow.html`.

- **"Your reviews" tile.** This is the account's own list, one row per product bought:
  - Premium Mpillow (your pillow, delivered 20 Nov): Write a review, +100.
  - Basic Mpillow (Mum's pillow): sent Wed 16 Dec, "Waiting for our check", usually within 2 days, "+100 once checked".
  - Mbolster (Jamie's): Write a review, +100.
  - Under the list, one line: "Our team checks every review before it shows on the product page. Points land once it's checked, whatever the stars."
- **The Google step** belongs to Mum's sent review: "Share it on Google too · +50", with Copy my review, Open Google Maps (placeholder `https://g.page/r/[STUDIO_ID]/review`) and I've posted it, and the small print "+50 once our team finds it on Google, whatever the stars. One Google review per account."
- **Desktop placement.** The tile is a full-width row of the Orders & visits bento, under the fit card and "Your customisations". The list is on the left and the Google card on the right, headed "For your Basic Mpillow review · sent Wed 16 Dec"; the footer line runs across both. Three tiles in one row was rejected because it would squeeze the fit card's four measurement boxes. The two rows stay even, and the Google buttons fit one line.
- **Phone placement.** The tile comes right after "Your customisations", and the Google card sits inside Mum's row. Every button is 44 px; the three Google buttons are full width.
- **Timeline.** There is a new past row: "16 DEC · WED · Sent a review of Mum's Basic Mpillow", with a "+100 once checked" chip and filter Shop. On desktop its meta reads "Waiting for our check · usually within 2 days"; on phone the chip alone says it. "Review your Premium Mpillow · +100 · Write a review" stays.
- **Filters** now count All 13, Care 4, Sleep 3, Shop 6, Visits 2 (were 12 and 5).
- **Totals are unchanged:** 1,004 / 344 / 660, +18 this month, 25 earlier activities · +32. Pending review points are in no total until our team has checked the review. Stamps are unchanged.
- **The honesty rules hold:**
  - same points whatever the stars;
  - the Google step offered to every reviewer;
  - no "only buyers" claim;
  - no health claims.

## Layout

The left sidebar is gone. A slim sticky top bar holds:
- the "Mpillow · Your account" brand;
- anchor chips: Today, Earn, Care, Pillows, Orders & visits, Settings;
- a 1,004 points pill;
- an avatar menu with Results, Orders, Bookings, Addresses and Sign out (drawn closed);
- an X that goes back to the shop.

Results, Orders, Bookings and Addresses are also reachable from links inside the tiles: All results, All orders, All bookings, Order details and Manage addresses.

**Desktop order**
1. Hero: greeting, plus an Up next pill showing +1 and Mark done.
2. Bento row: Your pillows (x-ray, You / Mum / Jamie switcher) on the left. On the right, Points with a Sleep log under it.
3. Earn, "Your pillow year": filter chips, and the timeline tile. Beside it on the right:
   - This month
   - Ways to earn
   - How points work
   - Stamps
4. Care calendar, full width: B's 12-week strip for both pillows at once, a "Covers your pillow and Mum's" line, Wash day: Friday and Add to calendar.
5. Orders & visits row: Next visit, Complimentary re-adjustment, Latest order, Warranty.
6. Fit card and Your customisations.
7. Settings row.

**Deviation from the suggested order.** The sleep log sits under Points, beside the tall pillow tile, rather than in a row with next visit and complimentary. Two reasons:
- It fills the space the 2-row pillow tile leaves.
- It puts the daily action high up.

That leaves next visit, complimentary, latest order and warranty as one even row of four. The fit card and customisations make a row of two below it.

**Phone order** (one column, every touch target 44 px or more):
1. Top bar and a chip row that scrolls sideways.
2. Greeting, then Up next with "after that" lines.
3. Pillows as a swipe row, then the firmness note.
4. Points, This month, Ways to earn (How points work open), Stamps.
5. Your pillow year: vertical, with filter chips.
6. Care calendar as one December month grid for both pillows, a legend, next-due rows with points, Wash day: Friday and Add to calendar.
7. Sleep log.
8. Next visit, then Complimentary and Warranty side by side.
9. Latest order, fit card, customisations, settings, Sign out.

Interactive bits use only CSS: `:has()` with radio inputs for the filters and the feel choice, and `<details>` for the menu, Earlier and How points work (closed by default on desktop). A Playwright check confirmed the filters work on both pages: All 12, Care 4, Sleep 3, Shop 5, Visits 2. No element of the old You / Mum toggle remains, and one calendar table shows.

## New features and the data each needs

| Feature | What it shows | Data |
|---|---|---|
| Points from activities | +N badges on actions, "+N earned" on past rows, "+20 from activities this month" on the Points tile | **NEW: an activity points ledger.** One row per award: customer, kind (care / sleep / visit / accessory bonus / naming / month complete), the source record, points, the date it was awarded and the date it becomes usable. The existing balance adds these. |
| Your pillow year (timeline) | Earlier (collapsed), past rows, the Today card, upcoming rows, "Later in 2027" | Derived from: delivery date per pillow (care dates), bookings, the points usable date, the replacement windows, and the ledger for past rows. Nothing new beyond the items below. |
| Mark done (care) | Ticks a weekly sheet wash, a monthly case wash or a yearly whole wash for every pillow due. Points land at once, per pillow | **NEW: care mark-done records:** task (sheets / case / whole), due date covered, done at, and one row per pillow it covered. A tick on any day before the next due date covers that wash. An unticked one shows "Moved on" and is never counted against the customer. |
| Care calendar | B's strip (desktop) and month grid (phone), one schedule for the account. Each done wash shows the points its tick earned | **NEW: a wash day on the account** (default Friday). Sheets every wash day, cases on the third one each month, the whole pillow on one yearly date for all pillows. Plus the mark-done records. |
| This month | +18 so far; 1 of 4 washes; a progress bar; "Tick all 4 for +5 more" | Ledger and mark-done records for the month. Washes that moved on are excluded from the 4, so nothing is ever "behind". |
| Reviews | A "Your reviews" tile (one row per product bought, sent-review state, Google +50 step); a timeline row "Review your Premium Mpillow" +100 and a past "Sent a review" row; two Ways to earn rows (+100 review on mpillow.com, +50 share on Google); a How points work line | **NEW: product reviews tied to an order and a product** (see the review flow board), and **a Google share claim** per account (claimed, matched by staff, paid). |
| Sleep log | Bedtime and wake time inputs; "How did your pillow feel?" (Too low / Just right / Too high); a 7-night bar chart of hours; a too-high marker; "+1 a night, up to 7 a week"; privacy line; Delete sleep log | **NEW: a sleep log:** customer, night (date), bedtime, wake time, feel. Private to the customer and deletable by them. Staff views should not show it unless the owner decides otherwise. There is no score and no health wording. |
| Firmness nudge | When the pillow felt too high or too low on 3 or more nights in 7: "Change the firmness at home" or the booked re-adjustment ("Book a re-adjustment" when none is booked) | Derived from the sleep log and bookings. |
| Visit points | "+50 when you attend" on the visit tile and in the timeline | **NEW: an attended flag (and when) on a booking.** The points are written when it is set, never when the booking is made. |
| Fresh accessories on schedule | "Fresh cover sheets for Mum's pillow · window opens 18 Feb · +50 bonus · Shop" | Replacement window per accessory type from the delivery date (**NEW config: interval per accessory**). The bonus is written with the order and becomes usable 30 days after delivery, like order points. |
| Ways to earn and How points work | The full list of values and rules | Static copy driven by the same config values. |
| Stamps | 3 of 5 collected: Named every pillow, First sleep week, Four fresh weeks; not yet: First whole wash, Check-up done. No points, no levels | Derived from the records above. Nothing new stored. |
| Top bar points pill | 1,004 points | Existing balance. |

## Owner decisions (all proposed, none are live)

1. **Point values:**
   - cover sheets wash +1 (weekly);
   - pillow case wash +2 (monthly);
   - whole pillow wash +5 (yearly);
   - log sleep +1 a night, up to 7 a week;
   - attend a re-adjustment or check-up +50;
   - fresh accessory in its window +50 bonus, on top of 1 point per S$1;
   - tell us who a pillow is for +10 (existing).
2. **Month complete, +5:** a bonus for ticking every wash due that month, once for the account (approved).
3. **Per pillow:** care points are per pillow, so one tick for two pillows earns twice (approved). About 81 points a year per pillow from washes, so no cap for now.
4. **Replacement intervals are not published anywhere.** The mockup assumes:
   - cover sheets: 6 months after delivery;
   - Pillow Case or Pillow Protector: 12 months.

   The window length (how long the bonus stays open once a window opens) is also undecided. Prices show as S$[PRICE].
5. **Sleep log back-dating:** last night or the night before only.
6. **Who marks a visit attended:** staff in the Admin Panel, or automatic when the booking passes. The mockup assumes staff.
7. **Do activity points ever move the milestone bonus bar?** The mockup says no: orders only. This is stated in How points work and in the screen-reader text of the bar.
8. **Care and sleep points usable at once:** yes in the mockup. Order points and the accessory bonus wait 30 days after delivery.
9. **The re-adjustment / check-up fee** stays S$[FEE], paid in person at your visit.
10. **Reviews:** +100 for a review on mpillow.com, once per product bought, paid once our team has checked it, whatever the stars. +50 once per account for sharing it on Google, paid when staff find it. **Risk (told to the owner):** Google's Maps rules forbid reviews a business rewards; Google can remove them and restrict the profile. Paying whatever the stars and offering the Google step to everyone lowers, but does not remove, that risk.

## Assumptions and choices

- **The month figure is +18.** "+18 points from activities this month" = care +2 (the Fri 4 Dec sheets, both pillows) plus sleep +16 (16 nights). Fri 11 Dec moved on; sheets and cases are both due today.
- **The usable 344 points break down as:** order MP-10217 279, naming 30 (your pillow, Mum's pillow, Jamie's Mbolster), activities 35. The 35 is the 25 earlier activities (+32) and the past 3 shown in the timeline (sleep 14 to 16 Dec). The earlier +32 = care ticks +7 (Fri 20 Nov sheets +1 and case +2 for Mum's pillow, yours arrived that day; 27 Nov +2; 4 Dec +2), November complete +5, and 20 nights of sleep +20.
- **"Your points stay until you use them"** is used in place of "never expire", which keeps the banned-word scan clean.
- **No streak counter, no "missed" and no red overdue states.** An unticked wash shows "Moved on" (dashed circle), and the next date stands.
- **The aftercare check-up reminder is unchanged and carries no points or offer.** Points appear only on the account page.
- **No sleep score, and no "improve your sleep".** The chart shows only hours and how the pillow felt.

## Checks run

- **Banned-word scan** (the brief's grep, plus Sleeper, member, household and he/she/his/her) on desktop.html, phone.html and reviews/flow.html: no hits (exit 1), re-run 19 Dec after the one-wash-day change.
- **A second grep** for status, game, streak, member, missed, overdue, treat, heal, improve, score, clinical and doctor: no hits.
- **Structure:** each file has 1 `<style>` and 0 `<script>`. The only `http` strings are the SVG xmlns namespaces. All four Figtree weights load.
- **Contrast** of the new pairs:
  - The lowest is 5.19 (out-of-month day numbers) and 5.46 (white on the light end of the points gradient).
  - The pale label blue on the points tile was 4.47 against the gradient's light end. It was raised to #eaf2ff (4.84).
- **Phone touch targets** were measured with Playwright: every link, button, summary and toggle is 44 px or more. The brand link and the "Show me" link were fixed in the second pass. The only smaller items are the text labels above the 44 px time inputs.
- **Iteration.** Every screenshot was reviewed across three to four passes. Fixes:
  - meta lines that rendered as boxes (a class name clash);
  - an invalid list child in the timeline;
  - a cramped sleep nudge;
  - long stamp labels;
  - the Today card's text column on phone (row icons hidden there);
  - the calendar month heading and arrow buttons on phone;
  - the result icons, which were not centred;
  - an empty gap under the timeline on desktop (the tile now stretches, with a "how dates work" footer).
