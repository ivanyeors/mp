# Own search & AI visibility data — slices

Parent: `../own-search-data-prd.md`. Triage label: `needs-triage` (each slice).

| # | Title | Type | Blocked by | Needs from the owner |
|---|-------|------|------------|----------------------|
| 01 | Free Domain Rating, weekly, with history | AFK + OPS | none | Free Ahrefs account → API key → `AHREFS_API_KEY` in Vercel |
| 02 | AI answer checks: questions, engines, weekly queue, spend cap | AFK + OPS | none | Keys: `OPENAI_API_KEY`, `PERPLEXITY_API_KEY` (and `XAI_API_KEY` for Grok). Claude reuses the existing key |
| 03 | AI answers panel: share, citations and cited pages per engine, competitor domains | AFK | 02 | — |
| 04 | Bing Webmaster API: backlinks, query stats, crawl issues, keyword stats | AFK + OPS | none | Verify www.mpillow.com in Bing Webmaster Tools; `BING_WEBMASTER_API_KEY` |
| 05 | Referring domains ledger: Bing + Search Console Links CSV + referral hosts | AFK | 04 | — |
| 06 | Keyword volumes: Keyword Planner (Bing until Ads access) | AFK + OPS | 04 | Google Ads manager account + developer token at Basic access |
| 07 | Site audit crawler + PageSpeed for key pages | AFK | none | `PAGESPEED_API_KEY` (free) |
| 08 | SERP snapshots for tracked searches + difficulty estimate | HITL | 01 | **Decision**: approve a SERP data vendor (~US$1–3/month after a US$50 top-up) |
| 09 | Agents read the data: `seo_agent_*` views, manual and agent files, playbook, check, company-sync | AFK | 01, 02 (views for later slices added as each lands) | Merge, then run `company-sync` |
| 10 | Later: quarterly Common Crawl referring domains for us and competitors | AFK | 05 | GitHub Actions secret for the Supabase service role |

Order: 01 and 02 first (02 is the AI citation data the owner asked for), then 03 and 09 so the agents
pick it up, then 04–07. 08 waits for the owner's decision; 10 only if 05 shows too few links.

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
