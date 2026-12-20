# Account home for several people

These are static mockups that build on the Final design. All figures are sample data.

**Updated 19 Dec 2026** (owner): one wash day for every pillow, and points for reviews. The point values and the several-people rules are approved.

The sample account is Mpillow Singapore, on Fri 18 Dec 2026:
- **You:** Premium Mpillow, size M (arrived Fri 20 Nov).
- **Mum:** Basic Mpillow, size S (since 18 Aug).
- **Dad:** Premium Mpillow, size M (arrived Fri 20 Nov).
- **Jamie:** Mbolster, Medium.

The headline points figures match the Final design: 1,004 points in all, 344 usable and 660 not usable yet. Usable comes from:
- 279 from MP-10217;
- 40 from naming 4 items;
- 25 from activities: 22 earlier and 3 shown (sleep, 14–16 Dec).

The 22 earlier points are "13 earlier activities · +22 points · since 17 Nov":
- 4 care ticks: Fri 20 Nov sheets +1 and case +2 (Mum's only; the others arrived that day), 27 Nov sheets +3, 4 Dec sheets +3;
- November complete, +5;
- 8 nights of sleep, +8.

This month (December) adds up to +14: care +3 and sleep +11. That is 1 of 4 washes (4, 18 and 25 Dec sheets and the 18 Dec cases; 11 Dec moved on and isn't counted). "Tick all 4 for +5 more."

## Files

| Board | Page | Generator | Screenshot | Width | Height |
|---|---|---|---|---|---|
| Desktop | `desktop.html` | `a-work/household-desktop.js` | `desktop.png` | 1440 | 4837 |
| Phone | `phone.html` | `a-work/household-phone.js` | `phone.png` | 390 | 11551 |
| How it scales | `states.html` | `a-work/household-states.js` | `states.png` | 1440 | 2885 |

The shared data and avatars live in `a-work/people.js`; the wash schedule is `calOne()` in `a-work/shared.js`. The brief the boards were built from is `BRIEF.md`; the 19 Dec changes are in `../SPEC-19dec.md`. The versions before this change are the `*.v2.js` generators and `NOTES.v2.md`.

Screenshots: `shoot-household-desktop.js`, `household-phone-shoot.js`, `shoot-household-states.js`. Checks: `check-household-desktop.js`, `household-phone-check2.js`.

## Decisions

**The Showing row**
- It shows Everyone, then one chip per person.
- It narrows these to the person chosen: Up next, the person cards, the timeline and the visits row.
- Points, the sleep log, orders, the care calendar and settings stay the account's.
- With one person on the account, there is no row.
- With 6 or more people, the first four names show and the rest sit under "more".

**One wash day**
- Every pillow on the account is washed on the same day: Fridays in the sample, chosen in Settings (desktop: a Wash day row of day chips; phone: Settings, Wash day).
- Cover sheets every Friday. Pillow cases on the third Friday of each month (20 Nov, 18 Dec, 15 Jan, 19 Feb). The whole pillow once a year, every pillow together: Fri 20 Aug 2027.
- One tick covers every pillow due, and points stay per pillow: +1 sheets, +2 case, +5 whole wash, each pillow. With three pillows a sheets tick is +3, a case tick +6, the whole wash +15.
- The care calendar is one strip (desktop) or one December month grid (phone), with a line naming the pillows it covers. There are no lanes, no person dots, no "One at a time", no "Mark both done" and no wash-day offer.
- Care rows show for You, Mum and Dad, and hide for Jamie. With Jamie chosen, the calendar shows "Nothing on Jamie's calendar".
- You tick a wash only in Up next and the Today card. Person cards show what's due ("Sheets and case", +3 for that pillow) with no button.

**Reviews**
- A timeline row after the Today card: "Review your Premium Mpillow", +100, Write a review. It's once per product you bought, so it is tagged to You and Dad.
- Ways to earn gains two rows: "Review a pillow or bolster · on mpillow.com, once per product you bought, whatever the stars" +100, and "Share your review on Google · once, whatever the stars" +50.
- How points work gains: "Review points land once our team has checked the review, whatever the stars."
- **Risk (not on the customer's page):** Google's Maps policy bans reviews a business pays for with discounts, free goods or services. Points count. Google removes such reviews and can stop a profile receiving new ones. The owner chose to give +50 anyway; the mockup keeps it the same whatever the stars and offers it to everyone, which lowers but does not remove the risk.

**Points**
- Care points are earned per pillow; one tick earns for each.
- The +5 month bonus is paid once per account.
- The sleep log covers only the account holder's own nights.
- The others get a weekly feel check, which earns no points.
- A visit earns +50 once, even if several pillows come along. Re-adjusting a Premium pillow at that visit uses that pillow's complimentary re-adjustment.

**Bolsters**
- They are never drawn.
- They have no wash dates and are never re-adjusted.
- They show the 10-year fillings warranty.

**Fit cards:** a person with no fitting on file sees "No in-store fitting on file for Mum yet" and "Book a fitting".

**Names**
- Names are managed in Settings under "Who your pillows are for".
- A name with an item can be renamed but not removed.
- Customers never see the word Sleeper.

## Checks (19 Dec)

- **Banned-word scan** (the brief's list, plus Sleeper, member, household and he/she/his/her, on visible text and aria-labels): no hits on any of the three pages. A self-test of the pattern catches "Her", "status" and "returns".
- **Structure:** each page has 1 `<style>` and 0 `<script>`.
- **Removed text:** none of "lane", "One at a time", "Mark both done", "Fridays for everyone", "Keep each pillow's own day" or "Tuesdays" remains in desktop or phone.
- **People filter, desktop (Playwright):**

  | Showing | Timeline rows | Calendar | Cards | Today rows | Mark buttons |
  |---|---|---|---|---|---|
  | Everyone | 13 | strip | 4 | 4 | 3 |
  | You | 8 | strip | 1 | 3 | 3 |
  | Mum | 5 | strip | 1 | 2 | 3 |
  | Dad | 8 | strip | 1 | 3 | 3 |
  | Jamie | 1 | empty state | 1 | 0 | 0 |

  The 3 Mark buttons are Up next (sheets) plus the Today card's sheets and cases. Category chips with Everyone: Care 4, Sleep 3, Shop 5, Visits 4, All 13.
- **People filter, phone:** timeline rows 13 / 8 / 5 / 8 / 0, Today rows 4 / 3 / 2 / 3 / 0, Due soon rows 4 for each person and 0 for Jamie (the month grid hides for Jamie).
- **Phone touch targets:** all at least 44 px, in all 5 filter states and both fit-card panels.
- **Avatars:** every visible avatar on desktop uses grid centring. On phone, the three in the fit-card switcher use the switcher's inline-flex centring (unchanged from before, still centred).
