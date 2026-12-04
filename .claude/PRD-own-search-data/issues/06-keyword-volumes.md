# Slice 06 — Keyword volumes

Type: AFK + OPS
Parent: PRD `own-search-data`
Triage: needs-triage
Blocked by: 04 (Bing fallback)

## What to build

- Migration: `seo_keyword_metrics` (PRD, "Data model") and `seo_keywords (keyword, locale, added_by, active)`
  seeded from `seo_target_queries` and the SEM agent's keyword list (EN and Chinese).
- On the 25th: Google Ads API `GenerateKeywordHistoricalMetrics` for Singapore (geo target 2702, verify) and
  English/Chinese → volume, 4-year monthly history, `competition_index`, bid range. Until Ads access is
  granted, Bing `GetKeywordStats` (Bing impressions, labelled as Bing).
- Analytics: a keyword table (volume, trend sparkline, bid range, our Search Console position).

## Acceptance criteria

- [ ] Fixture responses from both sources store rows with their `source`; charts never add Bing to Google volumes
- [ ] Rate limit respected (1 request a second per customer for Keyword Planner) in a fake-clock test
- [ ] `competition_index` is labelled "ad competition", never "difficulty"
- [ ] (OPS) Google Ads manager account, developer token at Basic access (Cloud project brand verification),
      OAuth refresh token stored like the other Google tokens

## Limits

- Keyword Planner access is granted for campaign tools; the application should say it supports the SEM work.
- Low-spend accounts may get ranges instead of exact volumes; store what comes back and show it as a range.
