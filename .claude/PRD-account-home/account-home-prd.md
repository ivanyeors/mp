# PRD — Account home: your pillows, your pillow year, and points for looking after them

**Status:** built 2026-12-20, awaiting owner review. Slices in [`issues/`](issues/README.md).
**Issue:** not filed.
**Owner request (2026-12-19):** the approved account home designs (Design canvas, pages *Final
design* and *Several people*), then "write PRD, then fan to worker agents to build, show me final
screen before we merge the PR".
**Design:** [`design/`](design/): `final-desktop.html`, `final-phone.html` (one account holder),
`people-desktop.html`, `people-phone.html`, `people-states.html` (several people),
`review-flow.html` (reviews). Open them in a browser; they are static and all figures are sample
data. Their notes are `design/NOTES-final.md`, `design/NOTES-people.md` and
`design/SPEC-19dec.md`. Where this PRD and a note differ, this PRD wins.
**Decision record:** ADR 0070 (points for care, sleep, visits and reviews).
**Builds on:** ADR 0030 (Points), ADR 0065 (Sleepers), ADR 0028 (CRM, Linked Google review),
`PRD-product-page-reviews` (Shop reviews on the product pages, staff check every review).

## Problem statement

1. **The account page is a list nobody comes back to.** `/account` is a column of cards: name,
   Points, one card per pillow, fittings, sign-in, aftercare settings and email preferences. It
   says nothing about what to do next.
2. **Looking after a pillow is invisible.** Cover sheets, cases and the pillow itself need
   washing, a Premium pillow has a complimentary re-adjustment window, and a yearly check-up is
   due. None of it is on the page, so none of it happens on time.
3. **Points come only from buying.** Between orders the balance never moves.

## Owner decisions (2026-12-19)

From the approved designs and their notes (`design/NOTES-final.md`, *Owner decisions*, and
`design/SPEC-19dec.md`). Items marked *design default* were proposed in the notes and are taken
as they are; each is one setting or one constant, and the owner can change it in review.

1. **One page, no sidebar.** `/account` loses the sidebar. A slim top bar holds the brand, anchor
   chips (Today, Earn, Care, Pillows, Orders & visits, Settings), the points total, an avatar
   menu (Results, Orders, Bookings, Addresses, Sign out) and an X back to the shop. Every other
   account page keeps the sidebar.
2. **Point values**, each a setting in Settings → Discounts → Points:
   - cover sheets washed **+1 per pillow**, pillow case **+2 per pillow**, whole pillow **+5
     per pillow**;
   - every wash of a month ticked **+5 per account**;
   - a night's sleep logged **+1**;
   - a visit attended **+50**;
   - a Shop review **+100**, once per product bought;
   - a Google review **+50**, once per account.
3. **One wash day for the account** (Friday unless the Customer picks another). Cover sheets
   every wash day; pillow cases on the third wash day of each month; the whole pillow once a
   year, every pillow together. One tick covers every pillow due; points are per pillow. A
   bolster has no wash dates.
4. **Nothing is ever missed.** A wash not ticked by the time the next one of its kind comes
   round has *moved on*. It is never shown as missed, late or overdue, and there is no streak.
5. **The month bonus counts only washes that have not moved on.** "1 of 4 washes … Tick all 4
   for +5 more."
6. **Reviews pay whatever the stars**, once Staff approve the review (ADR 0070 f). The Google
   step is offered to everyone who wrote a review, and pays when Staff link their Google review
   (ADR 0070 g). The risk was explained to the owner, who chose it.
7. **Several people on one account** (approved): a *Showing* row (Everyone, then one chip per
   person) narrows Up next, the pillow cards, the timeline and the visits row. Points, the sleep
   log, orders, the care calendar and settings stay the account's. No row for one person; from
   6 people, four names show and the rest sit under *more*.
8. **Sleep log back-dating:** last night or the night before (design default).
9. **A visit pays when Staff mark it attended** (design default), from the booking panel that
   already has *Attended*.
10. **Activity points never move the Milestone bonus** and are usable at once (design defaults;
    ADR 0070 h).
11. **The fee for a re-adjustment or check-up** reads "paid in person at your visit", with the
    real fee from the service prices.

## What exists, and what each part of the design needs

| Part of the design | Already there | New |
|---|---|---|
| Top bar, hero, Your pillows (x-ray, person switcher) | `loadOwnPillows`, `PillowXray`, `loadCustomerUnits` (names) | layout without the sidebar; tier and arrival date per pillow |
| Points tile and top bar total | `readPointsBalance`, `readPendingOrders`, `readMilestoneStanding`, `pointsCardFigures` | "+N points from activities this month" |
| Orders & visits row | `listMyBookings` (upcoming), `evaluateReadjustment` (complimentary window), `getCustomerOrders`, the 10-year fillings warranty | "+50 when you attend" |
| Fit card, Your customisations | `listOwnFittings`, `loadAccountResults` | — |
| Settings row | `AccountSecurity`, `AftercarePreferences`, `MarketingEmailPreference` | Wash day chips |
| Care calendar, Up next, Today card, This month | — | wash day, tick records, the schedule, `care_done` and `care_month` points |
| Sleep log, firmness nudge | — | private sleep nights, `sleep_logged` points |
| Your reviews tile, review rows | `product_reviews`, the product-page review form | the Customer's own reviews read, `review_checked` and `google_review_linked` points, a *posted it* claim |
| Visit points | `readjustment_bookings.status = 'attended'`, Staff's *Attended* action | `visit_attended` points |
| Your pillow year (timeline), filters, Ways to earn, How points work, Stamps | — | a customer-facing activity read; stamps derived, nothing stored |
| Add to calendar | `lib/appointments/ics.ts` (one event) | a recurring wash schedule `.ics` |
| Several people | Sleepers, `order_item_sleepers` | the Showing row |

## Solution

### The data (slice 02 builds all of it)

- **`customers.wash_day`** `smallint not null default 5` (ISO weekday, 1 Monday … 7 Sunday).
  Written only by the Customer's *Wash day* setting.
- **`care_ticks`**: `id`, `customer_id`, `task` (`sheets` | `case` | `whole`), `due_on` date,
  `pillows` integer > 0, `points_ledger_id` null, `created_at`; unique (`customer_id`, `task`,
  `due_on`). A tick is kept even when it earns nothing (Points off, a partner), so the calendar
  still shows it done.
- **`sleep_nights`**: `customer_id`, `night` date (the evening the night began), `bedtime` time,
  `woke_at` time, `feel` (`too_low` | `just_right` | `too_high`) null, `created_at`,
  `updated_at`; primary key (`customer_id`, `night`). Server-only, read only by the Customer's
  own page. No Staff page or export reads it.
- **`google_review_claims`**: `customer_id` primary key, `claimed_at`. The Customer's *I've
  posted it*; Staff see it on the Customer page so they know to look.
- **`points_ledger.activity_key`** `text null`, with a unique index on (`customer_id`, `kind`,
  `activity_key`) where it is not null. It is what makes each activity pay once:

  | Kind | `activity_key` | Points |
  |---|---|---|
  | `care_done` | `sheets:2026-12-18`, `case:2026-12-18`, `whole:2027-08-20` | per-pillow amount × pillows |
  | `care_month` | `2026-12` | month amount |
  | `sleep_logged` | `2026-12-17` | night amount |
  | `visit_attended` | the booking id | visit amount |
  | `review_checked` | the product id | review amount |
  | `google_review_linked` | `google` | Google amount |

  The ledger keeps the key after the sleep log is deleted, so a deleted night never pays again.
- **Settings keys** (read by `points_settings()` and `lib/points/settings.ts`):
  `points_care_sheets` 1, `points_care_case` 2, `points_care_whole` 5, `points_care_month` 5,
  `points_sleep_night` 1, `points_visit` 50, `points_review` 100, `points_google_review` 50.
  0 turns one off: it pays nothing and its offer disappears from the page.
- **One database function writes each kind**, server-only, in the pattern of
  `grant_pillow_named_points` (`20261215120000_points_pillow_named.sql`): it locks what it pays
  for, refuses partners and Points switched off, writes the ledger row with its `activity_key`,
  and returns the points written (0 when none). Nothing else inserts these kinds.

### The wash schedule (`lib/care/schedule.ts`, pure, slice 02)

All dates are Singapore calendar days.

- **A pillow is due from the first wash day after the day it arrived** (`orders.delivered_at`;
  slice 02 checks what an in-store collection records and uses that). A pillow that arrived on a
  wash day is not due that day. A returned unit is not counted; a bolster never is.
- **Cover sheets:** every wash day. **Pillow cases:** the third wash day of each month.
  **Whole pillow:** the first wash day on or after each anniversary of the arrival of the
  earliest pillow the Customer still holds, every pillow together.
- **A wash date exists only if at least one pillow is due on it**, and `pillows` is how many.
- **Open:** from its date until the day before the next date of the same task; the whole pillow
  stays open 35 days. **Moved on:** past that, unticked.
- **Month progress** (month of the due date): washes that have not moved on, and how many are
  ticked. The month bonus is paid by the tick after which every wash of that month is ticked or
  moved on, and none is still open or ahead.

### The page (slices 03 to 09)

Follow the mockups for layout, order and copy, desktop and phone. The parts and their owners:

| Part | Slice |
|---|---|
| Page without the sidebar, top bar, hero, Your pillows, Points tile, Orders & visits row, fit card, Your customisations, Settings row, the copy check | 03 |
| Care calendar (strip on desktop, month grid on phone), covers line, Wash day chips, Add to calendar | 04 |
| Sleep log tile, 7-night chart, feel, delete, firmness nudge | 05 |
| Your reviews tile, Google step, *I've posted it*, Staff's claim line | 06 |
| Up next, Your pillow year with its Today card, Earlier and Later, filters, This month, Ways to earn, How points work, Stamps, the Points tile's month line | 08 |
| Showing row for several people | 09 |

The page is English only, like every account page today.

### Copy rules (a check enforces them, slice 03)

Never on the page: Sleeper, member, profile, household, tier, level, status, rewards, wallet,
cashback, expiry wording, refund, money-back, guarantee, returns, readjust (say re-adjustment),
streak, missed, overdue, late, game, score, health claims (heal, treat, improve your sleep,
clinical, doctor), Money Pillow, he, she, his, her. Brand: Mpillow; products Premium Mpillow,
Basic Mpillow, Mbolster. "Your points stay until you use them", never an expiry line. A fee
reads "paid in person at your visit".

## User stories

1. As a Customer, I open my account and see what to do today, with the points each thing earns.
2. As a Customer, I tick *Mark done* after washing the cover sheets, and both pillows earn.
3. As a Customer who was away for a week, I see last week's wash as *moved on*, not missed.
4. As a Customer, I pick Sunday as my wash day, and every date moves to Sundays.
5. As a Customer, I add my wash schedule to my phone's calendar.
6. As a Customer, I log last night's sleep and how the pillow felt, and I can delete my log.
7. As a Customer whose pillow felt too high on three nights, I'm pointed to change the firmness
   or book a re-adjustment.
8. As a Customer, I write a review of my Premium Mpillow and see it waiting for the team's
   check, then +100 once it is approved, whatever I rated it.
9. As a Customer, I copy my review, open Google Maps, post it and tell Mpillow; +50 lands when
   the team finds it.
10. As a Customer who came to a re-adjustment, I get +50 once Staff mark me attended.
11. As a Customer with pillows for Mum and Jamie, I narrow the page to Mum and see only her
    pillow, dates and visits.
12. As Staff, I see that a Customer says they posted a Google review, so I know to link it.
13. As the owner, I set any of the amounts to 0 and that offer disappears.

## Non-goals (this round)

- **The fresh-accessory bonus** (+50 for a cover, case or protector bought in its replacement
  window): the intervals and the window length are not decided, and it changes order earning.
- **A weekly feel check for the other people** on the account.
- **Points for a customisation appointment**: it lives only in Google Calendar, with no
  *attended* record.
- **Taking activity points back.** None are clawed back (ADR 0070 h).
- **Translating the account page.**
- **Any change to the Review request** email or WhatsApp. It still offers nothing.

## Risks

- **Google may remove rewarded reviews and restrict the profile** (ADR 0070, Consequences).
  `points_google_review` = 0 stops it at once.
- **A tick is the Customer's word.** Amounts are small; the ledger shows any pattern.
- **The sleep log is personal.** It is server-only, never on a Staff page, deletable by the
  Customer, and holds no score or health wording.
- **The page reads many sources.** Each tile fails on its own: a read that fails hides that tile
  and logs, never the page.

## Success criteria

- The home page matches the mockups at desktop and phone width on the preview's sample account
  (screenshots shown to the owner before merge).
- Each point kind pays once, and only when its rule says, proven by tests that fail on a second
  payment.
- No banned word on the page, proven by the copy check.
