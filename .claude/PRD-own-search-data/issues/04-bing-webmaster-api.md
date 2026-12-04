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

- [ ] Fixtures for each method parse to the expected rows; `GetUrlLinks` follows `TotalPages`
- [ ] A link absent from two weekly pulls in a row gets `lost_on`; it is cleared if the link returns
- [ ] Bing query rows never mix with Search Console rows in existing charts (`source` filter test)
- [ ] (OPS) www.mpillow.com verified in Bing Webmaster Tools (import from Search Console), sitemap processed,
      `BING_WEBMASTER_API_KEY` set; the first Monday's cron response shows links > 0

## Limits

- Our own verified site only; no competitor data.
- Bing's AI Performance report has no API; keep the CSV import.
