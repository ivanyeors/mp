# 02 — Data, wash schedule and the six point kinds

**Issue:** not filed
**Type:** AFK, owner review (`supabase/`, Points); second check by the `reviewer` subagent
**Status:** specified
**Blocked by:** 01
**Labels:** `enhancement`, `area:points`

## Goal

Everything that stores an activity or pays points for one exists, is tested, and has one writer
per kind. The page slices (04, 05, 06, 08) only read it and call its actions.

## What to build

**Migration** (one file; follow `20261215120000_points_pillow_named.sql`, which also shows how
to grow `points_settings()` and recreate the views that read it):

- `customers.wash_day`, `care_ticks`, `sleep_nights`, `google_review_claims` and
  `points_ledger.activity_key` with its unique index, as the PRD's *The data* says. Server-only:
  nothing granted to anon or authenticated.
- The six kinds added to `points_ledger`'s kind check and positive-sign constraint.
- The eight settings keys seeded, and read by `points_settings()`.
- One function per kind, each the only writer of it, each refusing partners and Points off and
  returning the points written:
  - `record_care_tick(customer, task, due_on, pillows)`: inserts the tick (unique per customer,
    task and date, so a second tick writes nothing and returns 0) and pays `care_done` = amount
    × pillows. Refuses `due_on` after today (Singapore) and `pillows` < 1.
  - `grant_care_month(customer, month)`: pays `care_month` once per month. Called by the tick
    action only when the schedule says the month is complete.
  - `log_sleep_night(customer, night, bedtime, woke_at, feel)`: upserts the night (an edit
    changes it, pays nothing) and pays `sleep_logged` for a night not paid before. Refuses a
    night other than yesterday or the day before (Singapore).
  - `grant_visit_attended(booking)`: pays the booking's Customer once per booking, only when its
    status is `attended`.
  - `grant_review_checked(review)`: pays once per Customer and product, only when the review is
    `approved`, has an `order_id`, is of `mpillow-premium`, `mpillow-basic` or `mbolster`, and
    `customer_purchase_lines` shows that Customer's paid line of that product on that order.
  - `grant_google_review_linked(customer)`: pays once per Customer.

**Where the grants are called:**

- Staff's *Attended* on a re-adjustment booking (`lib/readjustment/lifecycle.ts`, the route
  `app/api/settings/readjustments/[id]/route.ts`) calls `grant_visit_attended`. A failed grant
  logs and never undoes the status change.
- Staff's *Approve* on a Shop review (find it from `lib/reviews/shop-reviews.ts` and the
  Telegram card handler) calls `approve_shop_review` (migration
  `20261220020000_approve_shop_review.sql`), which moves the review into approved and calls
  `grant_review_checked` in one transaction: a grant that fails leaves the review as it was,
  so approving it again pays. It never moves a review already approved, so an edit never pays.
- `link_google_review()`'s caller (`lib/crm/google-review-links.ts`) calls
  `grant_google_review_linked` after a link. Keep its guard test passing.

**Libraries:**

- `lib/care/schedule.ts` (pure): the PRD's *The wash schedule*. Inputs: wash day, today, the
  pillows held with their arrival dates, the ticks. Outputs: wash dates in a range with
  `pillows`, state (`ahead`, `open`, `done`, `moved_on`) and points; the open washes now; month
  progress; whether a tick completes its month.
- `lib/care/server.ts`: `loadCareState(admin, customerId, today)`: the wash day, the pillows held
  with arrival dates (pillow units not returned, on paid orders, by `delivered_at`; check what an
  in-store collection writes), and the ticks.
- `lib/points/activity.ts`: `readActivityHistory(admin, customerId, since)`: the Customer's
  ledger rows with kind, points, `activity_key`, note and date, for the page (no Staff fields).
- `lib/reviews/account-reviews.ts`: `loadAccountReviews(admin, customerId)`: for each of the
  three reviewed products the Customer bought (from `customer_purchase_lines`), the newest
  review's state (`none`, `pending`, `approved`, `rejected`), its date, whether `review_checked`
  was paid, and the product's page path; plus whether a Google claim or a `google_review_linked`
  payment exists.
- `lib/sleep/server.ts`: `loadSleepNights(admin, customerId, nights)` and the night rules.
- `lib/points/kinds.ts` labels; `lib/points/settings.ts` the eight amounts (type, defaults,
  parsing, zod, rows); `lib/points/terms.ts` the new rules, with the terms date moved on.

**Server actions** (`app/[lang]/account/activity-actions.ts`), each for the signed-in Customer
only, never taking a customer id from the client:

- `markWashDone(task, dueOn)`: recomputes the schedule on the server, refuses a wash that is not
  open, calls `record_care_tick` with the server's pillow count, then `grant_care_month` when the
  month is complete. Returns the points.
- `setWashDay(day)`: 1 to 7.
- `logSleep(night, bedtime, wokeAt, feel)` and `deleteSleepLog()` (all nights; ledger untouched).
- `claimGoogleReview()`: writes `google_review_claims` once.

**Settings:** the eight amounts on Settings → Discounts → Points
(`app/[lang]/settings/discounts/points-settings-card.tsx`), beside *Name a pillow*.

**Staff:** the Customer page's points history shows the new kinds with their labels. It never
shows the sleep log.

**Preview:** `.claude/skills/preview/fixtures/points.mjs` gains the settings; stand-ins for the
new RPCs so the page slices can call them in the preview.

## Acceptance criteria

- [ ] Test (`lib/care/__tests__/schedule.test.ts`): with wash day Friday, a pillow that arrived
      Fri 20 Nov is not due on 20 Nov and is due Fri 27 Nov; cases fall on 18 Dec 2026 and
      15 Jan 2027; the whole wash of an account whose first pillow arrived Tue 18 Aug 2026 falls
      on Fri 20 Aug 2027; on Fri 18 Dec the 11 Dec sheets wash is `moved_on` and 18 Dec sheets
      and case are `open`; December 2026 has 4 washes not moved on; a bolster adds nothing.
- [ ] Test: changing the wash day to Sunday moves every future date; past ticks keep their dates.
- [ ] Test: the month is complete only after the tick that leaves no wash of the month open or
      ahead, and never when nothing in it was ticked.
- [ ] Test or check against SQL: a second tick of the same wash, a second log of the same night
      (also after `deleteSleepLog`), a second *Attended*, a second approved review of the same
      product and a second Google link each write no ledger row.
- [ ] Test: partners, Points off and an amount of 0 write no row; the tick is still recorded.
- [ ] Test: a review without `order_id`, of another product, or rejected pays nothing.
- [ ] Test: none of the new kinds moves `points_milestone_progress`.
- [ ] Test: each server action refuses a signed-out caller and ignores any customer id sent.
- [ ] Test: `markWashDone` refuses a wash that is `ahead` or `moved_on`.
- [ ] `pnpm typecheck`, eslint on changed files, `pnpm checks` on changed checks.
- [ ] `reviewer` verdict on the diff (money path).
