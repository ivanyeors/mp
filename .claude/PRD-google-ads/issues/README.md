# Google Ads on Analytics — slices

| # | Title | Type | Blocked by |
|---|-------|------|------------|
| 01 | ADR 0062, glossary, owner setup guide | AFK (docs) | none |
| 02 | Ad spend ingest: GA4 Data API → `ad_spend_daily` | AFK | none |
| 03 | Google Ads card on Analytics → Traffic & search | AFK | 02 |
| 04 | Conversion upload: paid Orders → Google Ads (Data Manager API) | AFK | none |

Wave 1: 01, 02, 04 in parallel (no shared files except one call each in
`app/api/cron/results-sla/route.ts`). Wave 2: 03 on 02's branch.

The owner's steps in Google (link accounts, auto-tagging, Final URL suffix, conversion action,
service-account access, env vars) are in `docs/google-ads-setup.md` from slice 01. Every slice
ships a no-op when its env vars are unset.
