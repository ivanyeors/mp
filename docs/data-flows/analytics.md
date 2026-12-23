# Analytics: how a sale becomes a margin figure

Where every money figure on Admin Panel → Analytics comes from, when a sale
counts, how it gets its cost, and what happens when it has none. Terms follow
`CONTEXT.md`; the decision is ADR 0036.

Analytics tracks this site's sales only. Shopify is not read.

## A sale is what Stripe took, or what Staff marked paid

```mermaid
flowchart TD
  wh["POST /api/stripe/webhook<br/>checkout paid · refunds · disputes"] -->|"occurred_at = event time"| op[(order_payments)]
  acc["POST /api/results/[id]/accept<br/>hold capture · Balance payment"] -->|"occurred_at = capture's<br/>balance transaction"| op
  op --> load["loadSalesReport()<br/>lib/analytics/sales-report.ts"]
  o[(orders · paid_at set)] --> load
  pm[(order_margins)] --> load
  oi[(order_items<br/>unit_cost · total_cost)] --> load
  load --> rep["buildSalesReport()<br/>lib/analytics/sold-lines.ts"]
  rep --> kpi["Revenue · Gross margin · Margin % · Cost coverage"]
  rep --> gaps["Sales with no cost"]
  rep --> bd["Margin by product / part"]
  rep --> tl["Sales over time"]
```

Every customer-started payment goes through Stripe: shop Checkout, a Result's
Authorization hold and its capture, a Balance payment by link or at the
counter reader, and a re-adjustment fee paid online before 2026-12-15 (since then
that fee is paid in person at the visit, on a Staff order: ADR 0064). The money ledger (`order_payments`) is
written from those (the Stripe webhook and Result Accept) and from one more
place: Staff marking a Staff order paid (ADR 0056), by a Stripe payment they
pick, or as paid outside Stripe (cash, a transfer), which writes a `charge`
with no Stripe id and `metadata.source = 'outside_stripe'`.

- **When a Sale counts.** An Order is a Sale once its ledger holds a Stripe
  `charge`, or one marked `outside_stripe`, and the payment flow has confirmed
  it (`paid_at` set). `isSaleCharge` (`lib/ecommerce/outside-stripe.ts`) is the
  test; a `charge` with no Stripe id and no such mark does not count. A payment
  that lands on a cancelled Order is flagged for Staff to refund or reinstate,
  and is not a Sale until then.
- **When it is dated.** By its latest charge's `occurred_at`, Stripe's own time
  for the money, never by when our code wrote the row:

  | Ledger row | Written by | `occurred_at` |
  |---|---|---|
  | Shop / re-adjustment charge (re-adjustment: paid online before 2026-12-15) | `checkout.session.completed` / `async_payment_succeeded` | the event's `created` (for PayNow, when the money settled) |
  | Result hold capture | Accept | the capture's balance transaction (`paymentIntentCapturedAt`) |
  | Result Balance payment | Accept | the same, for the Balance payment's intent |
  | Refund | `charge.refunded`, or `refund.updated` for one that settles later (PayNow) | the refund's `created` |
  | Staff order marked paid by a Stripe payment | `markStaffOrderPaid` | the payment's capture (`paymentIntentCapturedAt`) |
  | Staff order marked paid outside Stripe | `markStaffOrderPaid` | when Staff marked it; for a Dropped Result recorded as paid in store, the Result's `created_at` (ADR 0069) |
  | Refund recorded by hand (paid outside Stripe) | `recordOutsideRefund` | when Staff recorded it |
  | Dispute loss and fee, refund reversal | `charge.dispute.closed`, `refund.failed` | the event's `created` |

  A Result paid in two parts (a Balance payment, then the hold's capture) is
  sold when the second lands: the moment Stripe held the whole price. A
  customer who paid a Balance payment and closed the tab is dated by that
  payment, however late Accept ran. `orders.paid_at` carries the same Stripe
  time.
- **Revenue** is product revenue after discounts and refunds, before shipping
  and tax: `order_margins`' gross margin + COGS, which the ledger scales down
  for refunds and lost disputes. A refund comes off the Sale it belongs to.
  An Order's revenue is spread over its lines by list price.
- **COGS** is the cost frozen on each line when it sold, less restocked
  returns. **Gross margin** is costed revenue minus COGS, and **Margin %** is a
  share of costed revenue. **Cost coverage** is the share of revenue whose cost
  is known.

The cards, the breakdown and the timeline are all sums of the same sold lines,
so they reconcile with each other.

## A sale with no cost is never $0 cost

A line with no frozen cost is reported as uncosted revenue. It stays in
Revenue, out of the margin, and appears under **Sales with no cost**. Before
2026-10-28 such lines counted as costing $0, which showed their whole revenue
as profit; that is how the page reported 86.6% for May–Oct 2026.

A Service takes no stock: its line carries the cost set in Costings → Service
fees, and none (counted as $0) when that is blank.

## How a sale is costed

| Channel | Written by | Cost of one unit |
|---|---|---|
| Shop | `POST /api/shop/checkout` | The Items `stockLinesForOrderItem` deducts for it: the chosen cover and case, the recipe and the fillings (`orderLinesCosts`) |
| Staff-made Order | `POST /api/shop/orders` | The same, per Variant line. A line with no Variant has no cost |
| Result | `POST /api/results/[id]/accept` | `assembleBuild`'s COGS for the build frozen on the line |
| Service | Result accept, `POST /api/shop/orders` (a Staff order's service line, how the re-adjustment fee is taken since 2026-12-15) | `service_prices.cost_price` |

An Item with no cost price counts as $0, as Result accept and the Costings
build cost count it. Until 2026-10-28 shop checkout costed a customised pillow
from its Variant's `cost_price`, which is its recipe's cost; a recipe carries
no fillings (ADR 0003), so the fillings were left out.

## Days, paging and stock

- **Singapore days.** The period is any first and last day, both counted in
  full. The client sends the instants `sgDayRangeIso` returns (midnight on the
  first day to midnight after the last, the end exclusive), and every loader
  reads them back with `sgDayRange` (`lib/analytics/sg-calendar.ts`). A server
  in UTC used to re-snap them to its own midnight, which pulled the previous
  month in, and until 2026-12-22 a period was rounded to whole months.
- **Sales over time** is by day for a period of up to 62 days and by month for
  a longer one (`sgBuckets`). A month only partly in the period counts just the
  days in it, and its label names them ("5–31 Aug").
- **Every read pages** (`lib/supabase/select-all.ts`). Supabase returns at most
  1,000 rows without an error. The inventory waterfall read one page of a
  2,389-row ledger, stopped at 9 Jul 2026, and closed at 19,438 units against
  the 17,203 that `inventory_balances` held.
- **Inventory movement** (Stock & builds tab) sums the whole stock ledger to
  each boundary. Balances are signed, as Inventory shows them, so the closing
  total for a period that ends today matches the Inventory page. A conversion
  (`assemble`) is netted per group before it counts as in or out. Turning a base
  filling into an altered one moves nothing in or out of Fillings, and shows on
  both sides only when the grouping keeps the two apart.
- **Stock value today** (at cost and at MSRP) is an as-of-now figure on
  Costings, not Analytics (ADR 0006).

## The tabs

| Tab | Question | Cards |
|---|---|---|
| Sales & margin | What did we sell, what did it cost, what did we keep? | KPIs, Sales with no cost, Margin by product / part, Sales over time |
| Sales (a role without Costings) | What did we sell, and what did it bring in? | Revenue, Sales over time. `getSalesReport` sends no COGS, margin, cost coverage, gaps or breakdown |
| Stock & builds | How did stock move, and what goes into each build? | Inventory movement, Stock value link, Product configuration |
| Customers | Who customises with us, and what stops people buying? | Results answers, Why people leave |
| Traffic & search | How do people find the site, and where do they go next? | Search visibility, Google Ads, Links, authority & site health, Prospect journey |

`?tab=` keeps a tab linkable. A tab mounts only while open, so it loads only
its own cards. The period applies to every tab except Search visibility, which
keeps its own range.

## The Google Ads card

`getGoogleAdsReport` (`app/[lang]/settings/analytics/google-ads-actions.ts`)
reads the DB only, through the service role, after the Analytics permission
check (ADR 0062):

| Figure | Source |
|---|---|
| Ad spend, clicks, campaign names, Last synced | `ad_spend_daily` (written daily by the results-sla cron from GA4), `max(fetched_at)` |
| Google Ads Orders | The Sales tab's sold Orders (`loadSoldOrdersById`, dated by their latest sale charge) whose Visit that paid, or the person's first Visit under the switch, carried `gclid`, `gbraid` or `wbraid` |
| Revenue, gross margin | The same sold lines as the Sales tab: `order_margins` revenue spread over lines, cost frozen on each line; a line with no cost stays out of the margin |
| Return on ad spend, cost per Order, Margin after ad spend | Worked out from the two above, "—" when there is nothing to divide by. Margin after ad spend goes only to a role with Costings |

Spend is shown in the currency GA4 reports and never converted; spend in two
currencies in one period is reported as such, not added up. The daily chart
stops at today in Singapore. With `GA4_PROPERTY_ID` or the service account
unset, the card says Google Ads is not connected and reads nothing. The owner's
steps are in Documentation → Google Ads setup (`docs/google-ads-setup.md`).

## Known gaps

- **The Shopify order mirror is no longer written.** Its webhook, daily
  catch-up and re-resolve on a Costings save were removed with the Shopify
  integration (1 Dec 2026). The `shopify_*` tables keep their old rows and are
  read by nothing.
- **A $0 Order** (fully discounted) has no Stripe charge, so it is not a Sale
  and its stock cost appears nowhere on Analytics.
