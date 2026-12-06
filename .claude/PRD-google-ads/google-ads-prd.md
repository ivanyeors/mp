# PRD: Google Ads on Analytics

Owner ask (2026-12-06): research, plan and implement Google Ads so Admin Panel → Analytics shows
what ads cost and what they sold, fully integrated with the analytics already here.

## Problem

Analytics already knows which paid **Orders** came from a Google ad: an **Entry source** records
`gclid`, `gbraid` and `wbraid`, `classifyVisit` reads them as Paid with platform Google, and a paid
Order names the **Visit** that paid (ADR 0007, amendment 2026-11-13). What it does not know is
what the ads cost. ADR 0007 set "reading ad platforms' APIs for spend" aside as a separate, larger
piece. Without spend, Staff cannot answer the only question that matters for ads: *did the money we
put into Google come back, and with how much margin?*

The other direction is missing too. Google Ads optimises bids on the conversions it is told
about. Today it can only hear the browser `purchase` event, which fires on a confirmation page.
That misses a **Result** paid later through Stripe or accepted by Staff, and it counts a purchase
the page saw rather than one Stripe confirmed.

## Solution

Three pieces, each optional and a no-op until its settings exist:

1. **Ad spend ingest.** Each day, read Google Ads cost, clicks and impressions per campaign per day
   from the GA4 Data API (GA4 imports them once Google Ads is linked to the property) into our own
   table. The DB stays the source of truth (ADR 0007, decision 1); the Analytics page never calls
   Google live. Same service account as Search Console; no Google Ads developer token.
2. **Google Ads card** on Analytics → Traffic & search: spend, clicks, Google Ads Orders and
   revenue (first-party, Stripe-dated, as everywhere else in Analytics), return on ad spend, cost
   per Order, and, for Staff who can see cost, margin after ad spend. By campaign and by day.
3. **Conversion upload.** Each day, send Google Ads every paid online Order whose Visit carried a
   Google click id, through the Data Manager API (the only route for offline conversions since
   2026-06-15; no developer token). Value is the Order total, time is when it was paid, and the
   transaction id is the Order number, so Google drops a duplicate of the browser tag's purchase.

## Decisions

- **Spend comes through GA4, not the Google Ads API or BigQuery.** The Google Ads API needs a
  developer token (a manager account and Google's approval). BigQuery Data Transfer needs a billed
  BigQuery project. GA4 already has the cost once the accounts are linked, and the service account
  already exists. Ceiling: GA4's campaign-level cost only, no ad group or keyword cost. Upgrade path:
  BigQuery Data Transfer for Google Ads into the same table.
- **Campaign match by id.** Auto-tagged clicks carry no campaign name. The owner sets an
  account-level Final URL suffix (`utm_source=google&utm_medium=cpc&utm_campaign={campaignid}`), so
  a Visit's `entry_campaign` is the campaign id the spend rows use. An Order from a click without
  it still counts, under *Campaign not tagged*.
- **Attribution is the Visit that paid** (last touch), with the existing *First visit* switch,
  never Google's own conversion columns. Google's numbers are modelled and would disagree with
  Orders by construction (the same reason ADR 0006 dropped live Shopify).
- **Click id plus hashed email** (owner, 2026-12-06). Each upload carries the Google click id and,
  when the Order has an email, its SHA-256 hash (enhanced conversions), never the readable email.
  The privacy policy and the analytics notice say so in the same change, before any upload can
  run. An Order counts when the Visit that paid, or any Visit of the same person in the 90 days
  before payment, carried a Google click id (the latest such click is sent), so a click on a phone
  and a purchase on a laptop still reach Google.
- **The upload is the primary Google Ads conversion.** The GA4 `purchase` import, if the owner
  adds it, is set to secondary (observe only), so Google does not count a sale twice.
- **Refunds are not sent back** (v1). Ceiling: a refunded Order still counts in Google's bidding.
  Upgrade path: Data Manager conversion adjustments.
- **No new cron.** Both jobs chain onto `results-sla`, as GA sync and Search Console do (Hobby cron limit).
- **SGD.** Cost is stored in the currency GA4 reports it in, with that currency recorded; the card
  shows SGD only when it is SGD and says so plainly when it is not, rather than converting.

## Out of scope

Meta, TikTok and Microsoft ads spend; ad group, keyword and search term reports; changing
campaigns or budgets from the platform; the Google tag itself (GTM owns tags, ADR 0007).

## Slices

See `issues/README.md`.
