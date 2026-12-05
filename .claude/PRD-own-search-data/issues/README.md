# Own search & AI visibility data — slices

Parent: `../own-search-data-prd.md`. Triage label: `needs-triage` (each slice).

| # | Title | Phase | Status | Needs from the owner |
|---|-------|-------|--------|----------------------|
| 01 | Free Domain Rating, weekly, with history | 1 (free) | **Built**, panel and competitors list in phase 2 | Done: `AHREFS_API_KEY` in Vercel |
| 04 | Bing Webmaster API: query and page stats, backlinks, crawl issues, keyword impressions | 1 (free) | **Built** | Done: `BING_WEBMASTER_API_KEY` in Vercel |
| 07 | Site audit crawler + PageSpeed for key pages | 1 (free) | **Built**, panels in phase 2 | Done: `PAGESPEED_API_KEY` in Vercel |
| 05 | Referring domains ledger (+ Search Console Links CSV, referral hosts) | 2 | **Built** | Upload a real Links export once, to confirm its headers |
| 09 | Agents read the data: `seo_agent_*` views, manual and agent files, playbook, check, company-sync | 2 | **Built**, except the playbook (on another branch) | Apply the views migration, merge, then run `company-sync` |
| 06 | Keyword volumes: Google Ads Keyword Planner (Bing's half is in 04) | parked (free) | Waits for an Ads account | Google Ads manager account + developer token at Basic access |
| 10 | Quarterly Common Crawl referring domains | parked (free) | Only if 05 shows too few links | GitHub Actions secret for the Supabase service role |
| 02 | AI answer checks: questions, engines, weekly queue, spend cap | parked (paid) | Waits for the owner | API keys for OpenAI, Perplexity (and xAI) |
| 03 | AI answers panel | parked (paid) | After 02 | — |
| 08 | SERP snapshots for tracked searches + difficulty estimate | parked (paid) | Waits for the owner's decision | Approve a SERP data vendor (~US$1–3/month after a US$50 top-up) |

Phase 1 is free sources only, stored raw (owner, 2026-12-04: "everything free at the moment, only
forever-free APIs, then an analytics calculation logic layer after"). Phase 2 is that calculation layer:
metrics and panels from the phase-1 tables, and the agents' views.

Phase 1 setup (2026-12-05): the three keys are in Vercel production, and
`20261204100000_seo_free_sources.sql` is applied to the live database. Data starts once the code is
merged and the staged build promoted.

Phase 2 (2026-12-05): the Analytics card "Links, authority & site health" (Domain Rating with competitors,
referring domains, site health, page speed on phones, Bing search, searches close to page one) and
`20261205100000_seo_agent_views.sql`, not yet applied. The rules both share are in the PRD's
"Calculation rules (phase 2)".

```mermaid
graph TD
  s01[01 Free DR] --> s08[08 SERP + difficulty]
  s01 --> s09[09 Agents read the data]
  s02[02 AI answer checks] --> s03[03 AI answers panel]
  s02 --> s09
  s04[04 Bing Webmaster API] --> s05[05 Referring domains]
  s04 --> s06[06 Keyword volumes]
  s05 --> s10[10 Common Crawl, later]
  s07[07 Site audit]
```
