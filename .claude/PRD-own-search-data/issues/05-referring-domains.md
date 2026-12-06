# Slice 05 — Referring domains ledger

Type: AFK
Parent: PRD `own-search-data`
Triage: needs-triage
Blocked by: 04

## What to build

- Extend `lib/seo-metrics/csv-import.ts` to recognise Search Console's Links exports ("Top linking
  sites", "Latest links") → `seo_backlinks` with `via = 'gsc_csv'`.
- A weekly job adds referral hosts from `analytics_visits.referrer_host` (channel `referral`) as
  `via = 'referral'`: links that actually send visitors.
- Analytics → Traffic & search: "Referring domains": total, new and lost this range, by source; list of new
  domains with first-seen date and a sample linking page.

## Acceptance criteria

- [x] The same linking domain from Bing, the CSV and a referral visit counts once, with all three sources shown
- [x] Our own domains, payment and auth hosts (Stripe, Google sign-in) and AI assistants never count as referring domains
- [x] Re-uploading the same CSV changes nothing
- [x] Preview screenshots on sample data
