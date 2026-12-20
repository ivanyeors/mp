# 04 — Care calendar, wash day, Add to calendar

**Issue:** not filed
**Type:** AFK
**Status:** specified
**Blocked by:** 02, 03
**Labels:** `enhancement`, `area:storefront`

## Goal

The Care section of `design/final-desktop.html` and `design/final-phone.html`: one schedule for
the account, what is done, open, ahead and moved on, the points each tick earned, the wash day
setting, and the schedule in the Customer's own calendar.

## What to build

- **`careCalendar` slot** (`components/account/home/care-calendar.tsx`), from slice 02's
  `loadCareState` and `lib/care/schedule.ts`:
  - **Desktop:** the 12-week strip (6 weeks back, today, 5 ahead), rows *Cover sheets · Weekly,
    Fridays · +1 each pillow*, *Pillow cases · Monthly, third Friday · +2 each*, *Whole pillow ·
    Yearly, together · +5 each · Next: Fri 20 Aug 2027*, with the weekday and amounts from the
    data and settings. Done cells show the points that tick earned; open cells are marked due;
    moved-on cells are a dashed circle, never red.
  - **Phone:** the current month grid, wash days marked, done "+2", due today, ahead; a legend;
    the next-due rows with points.
  - A **covers line**: "Covers your pillow and Mum's. Jamie's Mbolster has no wash dates." from
    the names (slice 03's names, *your pillow* for the account holder's own).
  - **No Mark done here.** Ticks happen in Up next and the Today card (slice 08).
  - With no pillow (bolsters only, or nothing arrived yet), a short empty state instead of the
    grid.
- **`washDay` slot** (`components/account/home/wash-day.tsx`): Mon to Sun chips, the current
  one selected, calling `setWashDay`; the line "Every pillow on the account is washed on this
  day. Pillow cases fall on the third one each month." Desktop in the Settings row; phone under
  Settings.
- **Add to calendar:** `GET /api/account/care/ics` for the signed-in Customer only, a
  `VCALENDAR` with recurring events (cover sheets weekly on the wash day; pillow cases monthly on
  the third wash day, `BYDAY=3FR` style; the whole pillow yearly), each starting at the first date
  a pillow is due, reusing `lib/appointments/ics.ts` escaping. A link in the calendar tile.

## Acceptance criteria

- [ ] Test: the strip for the sample account on Fri 18 Dec 2026 shows 11 Dec sheets moved on,
      18 Dec sheets and case due, 4 Dec done with its points, 25 Dec ahead.
- [ ] Test: a bolster-only account shows the empty state and no grid.
- [ ] Test: `setWashDay` from the chips moves the strip's dates.
- [ ] Test: the `.ics` has the three recurring rules for the wash day chosen, refuses a
      signed-out caller, and parses (each `BEGIN` has its `END`, lines folded at 75 octets).
- [ ] Copy check passes.
- [ ] `preview shoot /account` desktop and phone; the care section compared with the mockups.
