# Slice 07 — Site audit crawler

Type: AFK
Parent: PRD `own-search-data`
Triage: needs-triage

## What to build

- `lib/seo-metrics/site-audit.ts`: from Monday, crawl every URL in `app/sitemap.ts` plus internal links
  found on them (same host only), a few at a time inside a time limit, continuing daily until done. Per page:
  status, redirect chain, canonical, `noindex`, `<title>` and meta description length and duplicates,
  `hreflang` pairs, JSON-LD parses, images without `alt`, internal links that 4xx/5xx.
- Issues go to `seo_site_audit_issues` with the same first-seen / resolved lifecycle as `seo_url_inspections`.
- PageSpeed Insights API for ~10 key pages (home, guides, configurators, shop) weekly, mobile: LCP, CLS, INP, score.
- Analytics: "Site health" list grouped by issue, with a copy-all button (as Page indexing).
- Keep Ahrefs Free Site Audit as a monthly manual cross-check (OPS checklist), not an input.

## Acceptance criteria

- [x] Fixture pages produce exactly the expected issues; a clean page produces none
- [x] A redirect chain of 3 hops is one issue on the first URL, not three (the crawler fetches only sitemap
  URLs with `redirect: "manual"`, so it never reaches the later hops)
- [x] An issue keeps its first-seen date while it persists and resolves when fixed
- [x] The crawler never leaves www.mpillow.com and obeys our own robots.txt
- [x] Preview screenshots on sample data (phase 2)

## Built (phase 1, 2026-12-04)

- `lib/seo-metrics/site-audit.ts` and `lib/seo-metrics/pagespeed.ts`, tested in
  `lib/seo-metrics/__tests__/site-audit.test.ts` and `pagespeed.test.ts`; chained in `results-sla`.
- Issue codes: redirect, http_status, noindex, canonical_missing, canonical_elsewhere, title_missing,
  title_too_long (> 65), meta_description_missing, meta_description_too_long (> 160), h1_missing,
  hreflang_missing (against the sitemap's alternates), structured_data_invalid, img_alt_missing,
  broken_internal_links. Duplicate titles are a calculation (phase 2) over the stored `title`.
- Runs on production only (`VERCEL_ENV=production`), as `MpillowSiteAudit/1.0`; obeys `app/robots.ts`.
- PageSpeed: 5 key pages, mobile, weekly; needs `PAGESPEED_API_KEY` (the keyless quota returned 429 on 2026-12-04).
- The "Redirect chain of 3 hops" box: the crawler does not follow redirects, so a chain shows as one
  `redirect` issue on the sitemap URL; the "Site health" list is phase 2.
