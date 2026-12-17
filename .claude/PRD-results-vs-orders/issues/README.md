# Results end at payment: slices

Breakdown of `../results-vs-orders-prd.md`. Slices 01 to 07 move no money and change no Result or Order
status; slice 08 is a money path. Slice 06 adds a database filter (`supabase/`): owner review.
Owner additions (2026-12-16) are in slice 04 (Telegram), slice 06 (Lead) and slice 07
(reminders).

| # | Title | Status | Blocked by | Done when |
|---|-------|--------|------------|-----------|
| 01 | Glossary and ADR 0067: Results end at payment, Orders own fulfilment; **Dropped Result** | built, merged into `claude/pensive-bardeen-s4nx9k` (2026-12-17) | none | `CONTEXT.md` and the ADR say which page owns which status; the owner's four decisions (2026-12-17) are recorded in the ADR |
| 02 | Orders takes custom builds and its own problems: *Custom builds* filter, build spec on the row, link to the Result; "needs attention" shown and filterable; a count on the Orders sidebar entry | built, merged into `claude/pensive-bardeen-s4nx9k` (2026-12-17) | none | A written list of what *To build* and *Shipped* show today, each item found on Orders. Tests on both filters and on the sidebar count. Preview screenshots of Orders |
| 03 | Five tabs: `bucketFor` regrouped to To do, Waiting on customer, Done, Dropped; drop reasons; Pay told from Pay in-store | built, merged into `claude/pensive-bardeen-s4nx9k` (2026-12-17) | 01, 02 | A test per stage, per stuck reason and per channel: each lands in exactly one tab; the three unpaid problems land in *To do*; a paid Result is *Done* even when its Order needs attention. Preview screenshots |
| 04 | The row: Customer, Build, Channel, Status, Amount, one action; *Send to Telegram* kept, asking who measured when nobody is chosen; old columns to the Result page | built, merged into `claude/pensive-bardeen-s4nx9k` (2026-12-17) | 03 | Preview screenshots at desktop and phone width with no column cut off at 1440px; each tab's action opens the right place; a test that a send with no Measured by asks, saves and sends once |
| 05 | Queue behaviour: tab and filters in the URL, opening tab, sort, sidebar badge | built, merged into `claude/pensive-bardeen-s4nx9k` (2026-12-17) | 03 | Tests: URL to view state and back; sort order per tab; the badge equals the *To do* count on the same rows |
| 06 | Dropped to marketing: Customers filter *Customisation: Dropped* (not the same people as stage *Lead*), usable as a Segment; older Dropped Results with an email linked to their Customer; *Email these customers* and the marketing state on a Dropped row | built, merged into `claude/pensive-bardeen-s4nx9k` (2026-12-17) | 03 | Tests: a Customer who bought after dropping is left out; an unsubscribed Customer is listed but never an Audience recipient; the tab's link and the filter return the same people. Preview screenshots |
| 07 | Reminders while waiting: a last-day reminder for an assigned build; the same schedule for an unpaid Payment link; the row shows what was sent | built, merged into `claude/pensive-bardeen-s4nx9k` (2026-12-17) | none (the row text needs 04) | Tests on the planner: a build assigned on day 5 of 7 gets one reminder; none after paid, accepted, cancelled or expired; never two within 24 hours. Preview of both emails and the row |
| 08 | Money taken, Result not settled: after a capture the Result never goes back to the customer; *Finish this Order* for an interrupted accept; the cron never expires a captured hold | built on `prd/results-vs-orders/08-paid-but-not-settled` (2026-12-17), awaiting review | 03 | Tests: a failure after capture leaves the Result in *To do*, not *Waiting on customer*; *Finish this Order* makes exactly one Order and never captures twice; a captured hold is never expired or sent the unpaid email |

Slice 07 adds columns to `order_payment_links` (`supabase/`) and an email about a payment:
owner review, and the `reviewer` subagent if the diff touches a path in
`.claude/rules/money.md`.

## Later

- An automatic reminder for "left at the card step" (a new **Funnel step**, needs its own ADR).
