# Slice 02 — Ad spend ingest: GA4 Data API → `ad_spend_daily`

Type: AFK
Parent: `.claude/PRD-google-ads/google-ads-prd.md`
Blocked by: none

## Build

- Migration `supabase/migrations/<ts>_ad_spend_daily.sql`: table `ad_spend_daily`
  (`platform text` = `'google'`, `spend_date date` (Singapore day), `campaign_id text`,
  `campaign_name text`, `cost numeric(12,2)`, `currency text`, `clicks int`, `impressions int`,
  `fetched_at timestamptz`), unique `(platform, spend_date, campaign_id)`. RLS on, readable only by
  the roles that read the other analytics tables; copy the policy shape the nearest analytics
  staging table uses. Writes only by the service role.
- `lib/google/analytics-data.ts`: `runReport` for a GA4 property with the existing service account
  (`google-auth-library` JWT, scope `analytics.readonly`), mirroring `lib/google/search-console.ts`.
  Verify the dimension and metric names against the property's metadata
  (`properties/{id}/metadata`) docs before using them: expected `date`,
  `sessionGoogleAdsCampaignId` / `sessionGoogleAdsCampaignName` (or the cost-scoped equivalents)
  and `advertiserAdCost`, `advertiserAdClicks`, `advertiserAdImpressions`. Read the property
  currency from the response metadata.
- `lib/analytics/ad-spend/ingest.ts`: `runAdSpendIngestFromEnv(admin)`: unset `GA4_PROPERTY_ID` or
  service account → `{ ok: true, skipped: "not configured" }`. Otherwise fetch the last 7 days
  (cost data is restated for a few days), upsert on the unique key, drop the `(not set)` row only if
  its cost is zero. First run loads 90 days.
- Chain it in `app/api/cron/results-sla/route.ts` beside `runGscIngestFromEnv`, in its own
  try/catch, result in the response JSON.

## Acceptance criteria

- [ ] Row parsing turns a recorded GA4 response fixture into rows, including a cost string like
      `"12.345678"`, a `(not set)` campaign and a zero-cost day (test fails if cost is summed as a string)
- [ ] Upsert is idempotent: running twice over the same window leaves the same rows (test)
- [ ] Not configured → no network call, skipped result (test)
- [ ] One failing ingest does not stop the rest of the cron (existing cron test pattern)
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm checks` green in CI
