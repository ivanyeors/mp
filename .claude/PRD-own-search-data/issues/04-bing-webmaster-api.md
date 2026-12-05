# Slice 04 — Bing Webmaster API

Type: AFK + OPS
Parent: PRD `own-search-data`
Triage: needs-triage
Picks up the OPS half of `PRD-search-visibility` slice 15 (verify the site in Bing Webmaster Tools).

## What to build

- `lib/bing/webmaster.ts`: JSON endpoint `https://ssl.bing.com/webmaster/api.svc/json/<Method>?apikey=…`
  (SOAP/POX were retired on 31 Aug 2026). Methods: `GetLinkCounts`, `GetUrlLinks` (paged),
  `GetQueryStats`, `GetPageStats`, `GetCrawlIssues`, `GetKeywordStats`, `GetRelatedKeywords`.
- Mondays, chained in `results-sla`: links → `seo_backlinks` (`via = 'bing'`); query and page stats →
  `seo_daily_metrics` with `source = 'bing_web'`; crawl issues → `seo_site_audit_issues` (`issue` prefixed
  `bing:`). Back off on 429 and stop the job for the day.

## Acceptance criteria

- [x] Fixtures for each method parse to the expected rows; `GetUrlLinks` follows `TotalPages`
- [x] A link absent from two weekly pulls in a row counts as lost (13 days behind the latest pull, computed,
  no stored `lost_on`); it is live again once it returns (`referring-domains.test.ts`, phase 2)
- [x] Bing query rows never mix with Search Console rows in existing charts (`source` filter test)
- [ ] (OPS) www.mpillow.com verified in Bing Webmaster Tools (import from Search Console), sitemap processed,
      `BING_WEBMASTER_API_KEY` set; the first Monday's cron response shows links > 0

## Limits

- Our own verified site only; no competitor data.
- Bing's AI Performance report has no API; keep the CSV import.

## Built (phase 1, 2026-12-04)

- `lib/bing/webmaster.ts` (client) and `lib/seo-metrics/ingest-bing.ts`, tested in
  `lib/seo-metrics/__tests__/ingest-bing.test.ts`; chained in `results-sla`, weekly.
- Each part (query stats, page stats, backlinks, crawl issues, keyword impressions) is stored even if
  another fails; the run retries the next day until all succeed.
- Links keep `first_seen` and move `last_seen`; "lost" is phase 2 (a link whose `last_seen` is older than
  the latest pull), so the "lost_on" box above becomes a calculation.
- Keyword impressions use `country=sg&language=en-SG` (community-documented, not in Microsoft's reference).
- Not verified against a live key yet: `GetUrlLinks` takes `link` as a plain URL here; Microsoft's JSON
  sample shows it JSON-quoted. If the first run reports a `backlinks` error, try the quoted form.
