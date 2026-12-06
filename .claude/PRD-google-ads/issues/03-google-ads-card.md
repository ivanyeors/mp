# Slice 03 — Google Ads card on Analytics → Traffic & search

Type: AFK
Parent: `.claude/PRD-google-ads/google-ads-prd.md`
Blocked by: 02

## Build

- `lib/analytics/google-ads-report.ts`: pure `buildGoogleAdsReport({ spend, visits, orders, margins, attribution })`.
  - **Google Ads Order**: a paid Order (`paid_at` in range, dated by Stripe like the rest of
    Analytics, ADR 0036) whose Visit that paid (`converted_order_id`) has
    `entry_click_id_kind` in `gclid | gbraid | wbraid`; under *First visit*, the person's first
    Visit (reuse `lib/analytics/journey/first-touch.ts`).
  - Campaign of an Order = that Visit's `entry_campaign` when it matches a `campaign_id` in
    `ad_spend_daily`; otherwise *Campaign not tagged*.
  - Totals and per campaign: Ad spend, clicks, Orders, revenue, Return on ad spend, cost per
    Order, and, only when `canSeeCost`, Margin after ad spend (from `order_margins`). Divide-by-zero
    shows "—", never `Infinity` or `NaN`.
  - Per Singapore day: spend and revenue, for a small two-series chart.
- Server action beside the other Traffic actions, gated the same way; reads the DB only.
- `GoogleAdsCard.tsx` on the Traffic & search tab, after Search visibility. Uses the page's period.
  Match the visx and card patterns already on the page; read the `dataviz` skill before the chart.
  - States: not configured (one line and a link to the setup guide's steps, no chart); configured
    but no spend in period; spend shown. "Last synced" from `max(fetched_at)`. A non-SGD currency
    is labelled with its code, not converted.
  - Campaign table: name, spend, clicks, Orders, revenue, ROAS, cost per Order (+ margin after ad
    spend for cost viewers); *Campaign not tagged* row last.

## Acceptance criteria

- [ ] Report test: an Order whose paying Visit had `fbclid` or no click id is not a Google Ads Order;
      `gbraid` and `wbraid` are
- [ ] Report test: an unpaid or out-of-period Order is excluded; a refunded one follows whatever
      the Sales tab does with refunds (read `lib/analytics/sales-report.ts`, match it, test it)
- [ ] Report test: zero spend → ROAS "—"; untagged campaign Order counted under *Campaign not tagged*
- [ ] Margin after ad spend absent from the action's response when the user cannot see cost (test)
- [ ] `analytics-ui.check.ts` (or a new check) covers the card's three states
- [ ] Preview screenshots at desktop and phone width when the environment can run the preview
      skill; if it cannot, say so in the PR
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm checks`, `pnpm build` green in CI
