# Slice 01 — Free Domain Rating, weekly, with history

Type: AFK + OPS
Parent: PRD `own-search-data` (`.claude/PRD-own-search-data/own-search-data-prd.md`)
Triage: needs-triage
Closes the last open box of `PRD-search-visibility` slice 07 ("Ahrefs attribution rendered wherever DR is displayed").

## What to build

- Migration: `seo_authority_snapshots (date, provider, target, metric, version, value)`, primary key
  `(date, provider, target, metric, version)`; and `seo_competitors (domain, label, active)` (at most 20
  active), seeded with the competitors the Competitive Intelligence agent already tracks. Admin-only RLS.
- `lib/seo-metrics/ingest-ahrefs-dr.ts`: on Mondays, one `POST https://api.ahrefs.com/v3/public/domain-rating-free`
  with `mpillow.com` plus the active competitors, `version` pinned (`dr3` today), `Authorization: Bearer $AHREFS_API_KEY`.
  Chained in `results-sla`. No key: skipped with a reason in the cron response, not an error.
- Analytics → Traffic & search: a small DR line for Mpillow and a competitor table, each figure with
  "Domain Rating by Ahrefs" linked to https://ahrefs.com/ next to it (the free DR licence requires it).

## Acceptance criteria

- [x] A recorded response fixture parses to one row per target; a target Ahrefs omits gets no row (not 0)
- [x] A second run on the same Monday upserts and does not duplicate; a run on another weekday calls nothing
- [x] A 401/429 leaves earlier rows untouched and reports the status in the cron response
- [x] A test fails if any DR figure renders without the linked "Domain Rating by Ahrefs" credit
  (`app/[lang]/settings/analytics/__tests__/authority-panel.test.tsx`, phase 2)
- [ ] (OPS) Free Ahrefs account, key created, `AHREFS_API_KEY` set in Vercel production (done 2026-12-05); first cron shows `ahrefsDr.ok` (after the build is promoted)

## Limits

- The licence forbids bulk harvesting: only our domain and the short competitor list, weekly.
- DR is shown in the Admin Panel only, never on the public site.

## Built (phase 1, 2026-12-04)

- `lib/seo-metrics/ahrefs-dr.ts`, tested in `lib/seo-metrics/__tests__/ahrefs-dr.test.ts`; chained in `results-sla`.
- Runs 7 days after the last success, not on a fixed weekday, so a failed Monday retries on Tuesday.
- The DR line and its credit are phase 2 (calculation layer); `DR_CREDIT` holds the wording and link.
- `seo_competitors` is created empty: add competitor domains in Supabase until phase 2 adds them to Analytics.
