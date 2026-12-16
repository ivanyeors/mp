# Results end at payment: slices

Breakdown of `../results-vs-orders-prd.md`. No slice moves money or changes a Result or Order
status. Slice 06 adds a database filter (`supabase/`): owner review.

| # | Title | Status | Blocked by | Done when |
|---|-------|--------|------------|-----------|
| 01 | Glossary and ADR 0067: Results end at payment, Orders own fulfilment; **Dropped Result** | not started | none | `CONTEXT.md` and the ADR say which page owns which status; the owner has answered the PRD's three open questions |
| 02 | Orders takes custom builds: *Custom builds* filter, build spec on the row, link to the Result | not started | none | A written list of what *To build* and *Shipped* show today, each item found on Orders. Test on the filter. Preview screenshots of Orders |
| 03 | Five tabs: `bucketFor` regrouped to To do, Waiting on customer, Done, Dropped; drop reasons; Pay told from Pay in-store | not started | 01, 02 | A test per stage, per stuck reason and per channel: each lands in exactly one tab; the four money problems land in *To do*. Preview screenshots |
| 04 | The row: Customer, Build, Channel, Status, Amount, one action; old columns to the Result page and row menu | not started | 03 | Preview screenshots at desktop and phone width with no column cut off at 1440px; each tab's action opens the right place |
| 05 | Queue behaviour: tab and filters in the URL, opening tab, sort, sidebar badge | not started | 03 | Tests: URL to view state and back; sort order per tab; the badge equals the *To do* count on the same rows |
| 06 | Dropped to marketing: Customers filter *Customisation: Dropped*, usable as a Segment; *Email these customers* and the marketing state on a Dropped row | not started | 03 | Tests: a Customer who bought after dropping is left out; an unsubscribed Customer is listed but never an Audience recipient; the tab's link and the filter return the same people. Preview screenshots |

## Later

- An automatic reminder for "left at the card step" (a new **Funnel step**, needs its own ADR).
- "Order needs attention" shown on Orders alone (open question 3).
