# Points for looking after a pillow, logging sleep, visits and reviews

Status: Accepted (owner, 2026-12-19, approving the account home designs: "points are good …
add a google review session with points +100 points", then "i also want to give some points
when user share their reviews on google as well"). The PRD is
`.claude/PRD-account-home/account-home-prd.md`.

Amends ADR 0030 (Points are earned on purchases, a one-time bonus and naming a pillow; the
loyalty PRD's non-goal *Points for reviews*) and ADR 0028 (the CRM's rule against any incentive
for a review). The **Review request** itself does not change.

## Context

- **Points come only from buying today**, plus one-time bonuses and 10 for each pillow or bolster
  named (ADR 0065). Nothing on the account page gives a Customer a reason to come back between
  orders.
- **Looking after a pillow is the point of the account page.** Cover sheets washed weekly, the
  pillow case monthly and the whole pillow yearly keep it fresh; a booked re-adjustment keeps
  it fitting. The owner wants these to earn points, and asked for one wash day for every
  pillow: "no one will wash in different dates".
- **Reviews were ruled out for points.** The loyalty PRD's non-goals and the CRM's **Review
  request** both say a review earns nothing, because Google's policy forbids rewarding reviews.
  The owner was told this on 2026-12-19 and chose points for a review on mpillow.com, and also
  for sharing it on Google.
- **A point is worth S$0.01.** A pillow washed on every date earns about 81 points a year, S$0.81.
  A tick takes the Customer's word, so the amounts stay small.

## Decision

- **(a) Six new ledger kinds**, each written by one database function, server-only like the
  rest of the ledger, each amount a `site_settings` key editable in Settings → Discounts → Points:

  | Kind | Amount (default) | Paid |
  |---|---|---|
  | `care_done` | cover sheets 1, pillow case 2, whole pillow 5, **per pillow** | once per wash date, by the Customer's tick |
  | `care_month` | 5, per account | once per month, by the tick that leaves none of that month's washes undone |
  | `sleep_logged` | 1 | once per night the Customer logs |
  | `visit_attended` | 50 | once per visit, when Staff mark it attended |
  | `review_checked` | 100 | once per Customer and product, when Staff approve their Shop review of a Premium Mpillow, Basic Mpillow or Mbolster they bought |
  | `google_review_linked` | 50 | once per Customer, when Staff link a Google review to them |

- **(b) One wash day per account** (`customers.wash_day`, default Friday). Cover sheets fall on
  every wash day, pillow cases on the third one of each month, and the whole pillow once a year
  for every pillow together, on the first wash day on or after the anniversary of the account's
  first pillow. One tick covers every pillow the Customer holds that is due that day, and pays
  per pillow. A bolster has no wash dates.
- **(c) Nothing is ever missed.** A wash can be ticked from its date until the day before the
  next wash of the same kind. After that it has *moved on*: it earns nothing and is never shown
  as missed, late or overdue. The month bonus counts only washes that have not moved on.
- **(d) The sleep log is the Customer's own and private.** One night at a time, for last night
  or the night before. It holds bedtime, wake time and, if they say, how the pillow felt. Staff
  never see it. Deleting it deletes the log. Points already paid stay, and a night that was paid
  never pays again: the ledger keeps the night's date, not what was logged.
- **(e) A visit pays when Staff say it happened**, never when it is booked. One visit pays
  once, however many pillows came.
- **(f) A review pays whatever the stars.** Only a Shop review backed by the Customer's own paid
  purchase of that product pays (the review's `order_id`). It pays when Staff approve it, never
  when it is written. A rejected review pays nothing. Staff approve or reject for the reasons
  they always have, never for the rating.
- **(g) Google pays on Staff's link, once per account.** The Customer's *I've posted it* only
  tells Staff to look. The points come when Staff link a Google review to that Customer
  (**Linked Google review**), whatever its stars. The **Review request** email and WhatsApp
  stay as ADR 0028 has them: sent to every eligible Customer alike, with no mention of points.
- **(h) Activity points are usable at once**, are not taken back, earn nothing for partners or
  while `points_enabled` is off, and never move the **Milestone bonus**: it counts only points
  earned on orders.

## Consequences

- **Google may remove reviews and restrict the profile.** Its policy bans reviews a business
  rewards, and points count. Paying whatever the stars and offering it to everyone lowers that
  risk but does not remove it. The owner chose it knowing this. If Google acts, setting
  `points_google_review` to 0 hides the offer everywhere and pays nothing more.
- **A tick is the Customer's word.** At S$0.01 a point, a Customer who ticks every wash for ten
  pillows earns about S$8 a year. There is no cap; add one if the ledger shows abuse.
- **The account page takes on new records**: ticks (`care_ticks`), sleep nights
  (`sleep_nights`) and a visit's attended time. Each is written only by the Customer's own
  action, or Staff's for a visit.
- **The loyalty PRD's non-goal *Points for reviews* and ADR 0028's "no incentive" line are
  amended for the account page only.** The Review request still offers nothing.

## Considered options

- **A wash day per person or per pillow** — rejected by the owner: one household washes on one
  day.
- **Points for writing a review, at once** — rejected: a review Staff reject would have paid,
  and points would pay for an empty five-star review written to earn them.
- **Points for clicking *I've posted it*** — rejected: a click proves nothing, and Google never
  tells us who wrote a review.
- **A streak or a missed-wash count** — rejected: it turns care into a chore and blames the
  Customer for a week away.
