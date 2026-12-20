# 08 — Up next, Your pillow year, This month, Ways to earn, Stamps

**Issue:** not filed
**Type:** AFK
**Status:** specified
**Blocked by:** 02, 03
**Labels:** `enhancement`, `area:storefront`

## Goal

The Earn section of the mockups: what to do now and what each thing earns, a timeline of the
pillow year, and the rules in plain words.

## What to build

One read, `lib/account-home/pillow-year.ts`, builds every row from slice 02 (`loadCareState`,
the schedule, `readActivityHistory`, `loadSleepNights`, `loadAccountReviews`, settings) and what
exists (`listMyBookings`, `evaluateReadjustment`, the yearly check-up from
`lib/aftercare/checkup.ts`'s timing, orders). A pure function turns them into rows, each with a
date, a filter (`care`, `sleep`, `shop`, `visits`), a title, a meta line, points (earned or to
earn) and an action. Test the pure function.

- **`upNext` slot** (hero): the first thing to do now, its points and its button: an open wash
  ("Wash the cover sheets · Your pillow and Mum's" +2, *Mark done*), else log last night's sleep
  (+1), else the next booked visit. *Mark done* calls `markWashDone` and shows the points.
- **`pillowYear` slot:** filter chips All, Care, Sleep, Shop, Visits with counts; then
  - *Earlier*, collapsed: "25 earlier activities · +32 points · since 17 Nov" (activity rows
    older than 7 days);
  - past rows (the last 7 days): ticks, nights logged, reviews sent, visits attended, orders
    delivered, with the points they earned or "+100 once checked";
  - the **Today card**: every open wash with *Mark done*, *Log last night's sleep* (to the sleep
    log tile) when not logged, a review to write (*Write a review*, +100: a product delivered 14
    days ago or more with no review), the complimentary re-adjustment when one is open;
  - upcoming rows: the next wash dates for two weeks, the booked visit ("+50 when you attend"),
    the check-up ("Your yearly check-up · +50 when you attend, fee S$N paid in person at your
    visit");
  - *Later in 2027*: the whole wash, the check-up.
- Beside it (desktop) or after it (phone):
  - **This month:** "+18 so far", care and sleep lines, "1 of 4 washes", a progress bar, "Tick
    all 4 for +5 more" (only while washes remain open or ahead), or "Month complete +5".
  - **Ways to earn:** one row per kind whose amount is above 0, with the amounts from settings,
    including "Review a pillow or bolster you bought · on mpillow.com, whatever the stars · once
    per product" and "Share your review on Google · once, whatever the stars".
  - **How points work** (collapsed on desktop): usable at once for activities, order points
    after 30 days, "Your points stay until you use them", activity points don't move the
    milestone bar, "Review points land once our team has checked the review, whatever the
    stars."
  - **Stamps:** the five, collected or not, derived (PRD and CONTEXT **Stamp**), no points.
- **`pointsMonthLine` slot:** "+18 points from activities this month" in the Points tile.

## Acceptance criteria

- [ ] Test (pure rows): on the sample account and Fri 18 Dec 2026, the Today card has sheets +2
      and cases +4 with *Mark done*, and log sleep +1; filter counts match the rows; Earlier
      sums older activity rows.
- [ ] Test: a moved-on wash appears in no Today card and in no row as missed.
- [ ] Test: This month counts 4 washes for December 2026 on the sample, shows "Tick all 4 for +5
      more" with 1 done, and "Month complete" once `care_month` is in the ledger.
- [ ] Test: with an amount at 0, its Ways to earn row and every "+N" for it are gone.
- [ ] Test: *Mark done* in Up next and in the Today card calls `markWashDone` with the wash's
      task and date.
- [ ] Copy check passes.
- [ ] `preview shoot /account` desktop and phone; the Earn section compared with the mockups.
