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

- [ ] Fixture pages produce exactly the expected issues; a clean page produces none
- [ ] A redirect chain of 3 hops is one issue on the first URL, not three
- [ ] An issue keeps its first-seen date while it persists and resolves when fixed
- [ ] The crawler never leaves www.mpillow.com and obeys our own robots.txt
- [ ] Preview screenshots on sample data
