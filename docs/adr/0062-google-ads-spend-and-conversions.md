# Google Ads spend comes in through GA4, and paid Orders go back through the Data Manager API

Status: Accepted (PRD `google-ads`, owner request 2026-12-06: "research, plan and implement
Google Ads" on Analytics; click id plus hashed email: owner, 2026-12-06). Plan:
`.claude/PRD-google-ads/`. Owner steps: `docs/google-ads-setup.md`.

Takes up what ADR 0007's 2026-11-13 amendment set aside: reading an ad platform for spend.

## Context

Analytics already knows which paid **Orders** came from a Google ad. An **Entry source** records
`gclid`, `gbraid` and `wbraid`, `classifyVisit` reads them as Paid with platform Google, and a paid
Order names the **Visit** that paid (ADR 0007, amendment 2026-11-13). It does not know what the
ads cost, so Staff cannot answer the question ads exist for: did the money put into Google come
back, and with how much margin?

Google Ads, in turn, bids on the conversions it is told about. Today it can only hear the browser
`purchase` event on a confirmation page. That misses a **Result** paid later through Stripe or
accepted by Staff, and it counts a purchase the page saw rather than one Stripe confirmed. Since
2026-06-15 Google accepts offline conversion uploads only through the Data Manager API; the Google
Ads API blocks them.

## Decision

**Three pieces, each a no-op until its settings exist: a daily Ad spend ingest from GA4, a Google
Ads card on Analytics that counts our own Orders against that spend, and a daily Conversion upload
of paid Orders to Google Ads.**

- **Spend comes through GA4.** Once Google Ads is linked to the GA4 property, GA4 holds the cost,
  clicks and impressions per campaign per day. A daily job reads them with the GA4 Data API into
  our own table (`ad_spend_daily`), using the service account Search Console already uses; no
  Google Ads developer token. The table is the source of truth and the Analytics page never calls
  Google live (ADR 0007, decision 1). The last 7 days are read again each run, because Google
  restates cost for a few days.
- **Ad spend is what the platform reported, never estimated.** It is stored in the currency GA4
  reports it in, with that currency. The card shows SGD only when it is SGD and names the currency
  plainly when it is not; nothing is converted.
- **Campaigns match by id.** Auto-tagged clicks carry no campaign name. The owner sets an
  account-level Final URL suffix, `utm_source=google&utm_medium=cpc&utm_campaign={campaignid}`, so a
  Visit's `entry_campaign` is the campaign id the spend rows use. An Order from a click without it
  (before the suffix, or with the suffix removed) still counts, under *Campaign not tagged*.
- **A Google Ads Order is ours, not Google's.** A paid Order whose Visit that paid (last touch), or
  the person's first Visit under the existing *First visit* switch, carried a Google click id. It
  is dated by Stripe like every Sale in Analytics (ADR 0036). Return on ad spend and Margin after
  ad spend are computed from these Orders and the stored Ad spend; Margin after ad spend is shown
  only to Staff who can see cost. Google's own conversion columns are never the Orders figure.
- **The Conversion upload sends paid Orders through the Data Manager API.** Daily, every paid
  online Order (a shop checkout or an online Result, the Orders that name a Visit that paid) with a
  Google click id, as below. Value is the Order total in SGD, time is `paid_at`, and the
  transaction id is the Order number, the same id the browser `purchase` event sends.
- **Click id plus hashed email** (owner, 2026-12-06). An Order is sent when the Visit that paid, or
  any Visit of the same person (same Customer or email, never device signals: ADR 0007, decision 3)
  in the 90 days before payment, carried a Google click id; the latest such click is sent. So a
  click on a phone and a purchase on a laptop still reach Google. When the Order has an email, its
  SHA-256 hash goes with it (enhanced conversions), normalised as Google's Data Manager docs
  specify. The readable email never leaves the server, is never logged, and our upload table keeps
  neither the email nor its hash. The privacy policy and the analytics notice say so in the same
  change, so no upload can run before the disclosure is live.
- **The upload is the primary Google Ads conversion.** Google Ads ignores a second conversion with
  the same transaction id in the same conversion action, so a resend never double counts. The GA4
  `purchase` import, if the owner adds it, is a different conversion action, so it is set to
  secondary (observe only) and Google does not count a sale twice.
- **Refunds are not sent back** (v1). Ceiling: a refunded Order still counts in Google's bidding.
  Upgrade path: Data Manager conversion adjustments.
- **No new cron.** Both jobs chain onto `results-sla`, each in its own try/catch, as GA sync and
  Search Console do, within the Hobby plan's cron limit.

## Considered options

- **Google Ads API** for spend and uploads. Rejected: it needs a developer token, which needs a
  manager account and Google's approval, and since 2026-06-15 it refuses offline conversion
  uploads anyway.
- **BigQuery Data Transfer for Google Ads.** Rejected for now: it needs a billed BigQuery project.
  It is the upgrade path when ad group or keyword cost is wanted: it can fill the same table.
- **Google's own conversion columns as the Orders figure.** Rejected: Google's numbers are modelled
  (view-through, cross-device, its own attribution) and disagree with our Orders by construction,
  the same reason ADR 0006 stopped reading Shopify live.
- **Click ids alone, no hashed email.** Rejected by the owner (2026-12-06): a click on one device
  and a purchase on another would never reach Google. The hashed email comes with the privacy
  policy and notice disclosure.
- **A third cron.** Rejected: the Hobby plan's cron limit; `results-sla` already chains the other
  daily side jobs.

## Consequences

- Staff see Ad spend, Google Ads Orders, revenue, Return on ad spend, cost per Order and (for cost
  viewers) Margin after ad spend on Analytics → Traffic & search, from our database alone.
- Google Ads' own reports and our card will not match. The card is the figure for decisions; Google
  Ads' is what it bids on.
- The Conversion upload and the card count different sets on purpose. The card attributes an Order
  to the Visit that paid (or the first Visit); the upload also sends an Order whose Google click
  was on an earlier Visit of the same person within 90 days. Google can therefore hear about more
  Orders than the card counts as Google Ads Orders.
- Cost is campaign level only (GA4's ceiling): no ad group, keyword or search term cost.
- Orders from clicks before the Final URL suffix was set land under *Campaign not tagged*.
- A refunded Order still counts in Google's bidding until conversion adjustments are built.
- Google receives a one-way hash of a buyer's email, never the email. The owner accepts Google's
  customer data terms in Google Ads (`docs/google-ads-setup.md`, step 4).
- The owner's setup in Google (account link, auto-tagging, Final URL suffix, service-account
  access, conversion action, enhanced conversions) and the env vars `GA4_PROPERTY_ID`,
  `GOOGLE_ADS_CUSTOMER_ID` and `GOOGLE_ADS_CONVERSION_ACTION_ID` are in `docs/google-ads-setup.md`.
  With a variable unset, its piece skips and says so.
- Meta, TikTok and Microsoft spend, campaign changes from the platform, and the Google tag itself
  (GTM owns tags, ADR 0007) stay out of scope.
- Glossary: **Ad spend**, **Google Ads Order**, **Return on ad spend**, **Margin after ad spend**
  and **Conversion upload** in `CONTEXT.md`, Marketing.
