# PRD: Our own search and AI visibility data (in place of paid Ahrefs)

Status: Phase 1 built (2026-12-04); phase 2 built (2026-12-05). The agents' views migration
(`20261205100000_seo_agent_views.sql`) waits to be applied, then `company-sync`.
Asked for by the owner, 2026-12-04: track what Ahrefs' paid API offers from our own sources, keep
Ahrefs' free features, and line it up with the scheduled agents. Then (same day): **"everything free
at the moment, only implement forever-free APIs, then an analytics calculation logic layer after."**

## Phases

| Phase | What | Status |
|---|---|---|
| **1. Free raw data** | Forever-free sources only, stored as raw dated snapshots, no calculations and no new panels: Ahrefs free Domain Rating (01); Bing Webmaster queries, pages, backlinks, crawl issues and keyword impressions (04); our own site audit crawl (07); PageSpeed Insights for key pages (07). Already free and built before this: Search Console daily import, URL inspection, Generative AI / Bing AI CSV imports, AI referrals, AI crawler hits | **Built** |
| **2. Calculation layer** | Metrics computed from the phase-1 tables (referring domains new/lost, DR trend, Bing + Google visibility, keyword trends, site health, duplicate titles, striking-distance queries), the Analytics panels for them (with the DR credit), and the `seo_agent_*` views the scheduled agents read (09) | **Built**; views migration to apply |
| **Parked: costs money** | AI answer checks and their panel (02, 03): every engine bills per call, and Gemini's free tier forbids storing grounded results. SERP data vendor and difficulty estimate (08) | Waits for the owner |
| **Parked: free, not yet** | Google Ads Keyword Planner (06's Google half): free, but needs a Google Ads manager account and Basic API access. Common Crawl (10): free, but a quarterly 8 GB job outside Vercel | When the account exists / if 05 shows too few links |

Until phase 2, the free data that answers "are AI engines citing us" is what we already had: Search
Console's Generative AI report and Bing's AI Performance report (CSV uploads on Analytics), AI
assistant referrals and AI crawler hits.
Builds on: `PRD-search-visibility` (Search Console ingest, AI referrals, AI crawler hits, CSV
imports, target queries, page indexing). Decision record: `docs/adr/0061-search-data-from-primary-sources.md`.
Site: `https://www.mpillow.com` (since the cutover on 20 Nov 2026).

## Problem Statement

The owner wants Ahrefs' AI citation counts (`GET /v3/site-explorer/ai-responses-count`, citations and
cited pages per AI platform) on the Analytics page, and asked whether the free account covers it.

**It does not.** Checked against Ahrefs' docs on 2026-12-04:

- The v3 API needs a paid plan. The cheapest is **Lite at US$129 a month** (200,000 API units).
  Ahrefs Free (formerly Ahrefs Webmaster Tools) has no API. The US$29 Starter plan gets test
  queries only. ([ahrefs.com/seo-api](https://ahrefs.com/seo-api),
  [help: API v3](https://help.ahrefs.com/en/articles/6559232-about-api-v3),
  [changelog 13 May 2026](https://docs.ahrefs.com/api/docs/changelog.md))
- `ai-responses-count` costs 15 units per platform, at least 50 units a call, so about 150 units
  for all ten fields ([endpoint](https://docs.ahrefs.com/en/api/reference/site-explorer/get-ai-responses-count)).
  It is one figure for one date over Ahrefs' own prompt set. It is not a history.
- Brand Radar, Ahrefs' AI visibility product, is US$199 a month per platform or US$699 for all
  ([ahrefs.com/brand-radar](https://ahrefs.com/brand-radar)).
- **What stays free:** the Domain Rating endpoint (`POST /v3/public/domain-rating-free`, free key,
  up to 1,000 domains a request, credited "Domain Rating by Ahrefs"), and Ahrefs Free in the browser
  for verified sites: own-site backlinks and keywords (1,000 rows visible), Site Audit (5,000 crawl
  credits a month) and Web Analytics. The browser tools have no API.

Most of what the paid API sells for a single small site comes from data we can get first-hand,
often more exactly:

- Our own keywords and positions come from Search Console, which we already import daily.
  Ahrefs only estimates them.
- Our backlinks come from Bing Webmaster Tools' API and Search Console's Links export.
- AI citations come from asking the AI engines our customers' questions through their official
  APIs and recording what they cite.

What cannot be rebuilt is Ahrefs' index of the whole web. We get no traffic estimates for
competitors, no complete keyword lists for competitors, and only partial competitor backlinks.

## Solution

The platform measures and the scheduled agents interpret.

1. **The platform measures.** Jobs chained in the daily `results-sla` cron call official APIs, store
   dated snapshots in Supabase and draw them on Analytics → Traffic & search. Every number is
   repeatable: the same prompts, model, settings and location each time, with model and cost
   logged on each row.
2. **The agents interpret.** The SEO, Content, SEM, Competitive Intelligence and Marketing Lead
   agents read the same numbers through read-only Supabase views (`seo_agent_*`) on their usual
   runs. They do not call these APIs themselves: their sessions hold no keys, and their own web
   searches are not Singapore Google results.
3. **Official APIs only.** We do not reverse-engineer or scrape Ahrefs, and we do not scrape
   Google, ChatGPT, Gemini or Copilot. Doing so breaks each service's terms, gets accounts banned
   and breaks without warning. "Doing it ourselves" means rebuilding each **measurement** from
   first-hand data, not copying Ahrefs' service.

## Feature map: Ahrefs paid API → our source

Ahrefs' API sections, from its OpenAPI spec (161 operations, read 2026-12-04):

| Ahrefs section | What it gives | Our source | Quality | Slice |
|---|---|---|---|---|
| Site Explorer: `ai-responses-count`, Brand Radar (`ai-responses`, citations, mentions, share of voice, cited pages/domains) | AI citations and mentions per platform | **AI answer checks**: our buyer questions asked weekly through the OpenAI, Perplexity, Claude and (optional) Grok APIs with web search, in Singapore; we record cited URLs and brand mentions. Google AI Overviews and AI Mode come from Search Console's Generative AI report, and Copilot from Bing's AI Performance report (both CSV, already imported) | Good for our questions, directional against the consumer apps | 02, 03 |
| Site Explorer: overview `domain-rating`, `domain-rating-history` | DR and its history | Ahrefs' **free** DR endpoint, weekly; we keep the history ourselves | Same number | 01 |
| Site Explorer: links (`all-backlinks`, `refdomains`, `anchors`, `broken-backlinks`, `refdomains-history`) | Our backlinks and referring domains | Bing Webmaster API (`GetLinkCounts`, `GetUrlLinks`), Search Console Links CSV, referral hosts in `analytics_visits`; new and lost by date | Partial (Bing's index is smaller) | 04, 05 |
| Site Explorer: search (`organic-keywords`, `top-pages`, `metrics`, `metrics-history`, `keywords-history`) for **our** site | Our keywords, positions, traffic | Search Console Search Analytics (already daily, `seo_daily_metrics`) + Bing `GetQueryStats` | Better than Ahrefs (actual data, not estimates) | done + 04 |
| Site Explorer for **competitors**, `organic-competitors`, `metrics-by-country` | Competitors' keywords and traffic | Not rebuilt. Partial view: who ranks for our tracked searches (slice 08) and who AI engines cite (slice 02) | Partial | 02, 08 |
| Keywords Explorer (`overview`, `volume-history`, `matching-terms`, `related-terms`, `search-suggestions`) | Volume, KD, CPC, ideas | Google Ads Keyword Planner API (volume, 4-year monthly history, CPC range, ideas); Bing `GetKeywordStats` / `GetRelatedKeywords` until Ads access is granted | Good for volume; KD is our own estimate | 06 |
| Keyword difficulty | How hard a search is to rank for | **Our estimate**, built from the DR of the domains in the Singapore top 10 (slice 08 + free DR), labelled "estimate" | Poor to partial: no free source exists | 08 |
| SERP Overview; Rank Tracker (`overview`, `competitors-*`, share of voice) | Top results and our rank for tracked searches | Our rank: Search Console. Full top 10, SERP features, AI Overview presence: a SERP data vendor (owner decision) | Good | done + 08 |
| Site Audit (`issues`, `page-explorer`, `page-content`) | Technical issues | Our own crawler over the sitemap, weekly; URL Inspection API (built); Bing `GetCrawlIssues`; PageSpeed Insights for key pages. Keep Ahrefs Free Site Audit as a monthly manual cross-check | Good | 07 |
| Competitive Analysis (`content-gap`, `link-intersect-*`) | Gaps against competitors | AI answer prompts where competitors are cited and we are not (02); striking-distance queries from Search Console; domain-level link intersect from Common Crawl (later) | Partial | 02, 10 |
| Batch Analysis | Metrics for many domains | Free DR endpoint for our competitor list (≤ 20 domains) | Partial | 01 |
| Web Analytics, Traffic Analytics | Visits, channels, referrers | First-party `analytics_visits` / channel mix (built) | Already ours | done |
| GSC Insights | Search Console views | Our Search Console import (built) | Already ours | done |
| Bot Analytics | Crawler hits | `ai_crawler_hits` (built) | Already ours | done |
| Content Helper (`topics`) | Topic coverage of top pages | The Content agent's run (reads the gaps in slice 09) | Partial | 09 |
| Social Media, Management, Subscription info | Posting, account admin | Not needed | — | — |
| Public (`domain-rating-free`, crawler IPs) | Free | Use as is | Same | 01 |

## Costs

| Option | Monthly cost |
|---|---|
| Ahrefs Lite, to call `ai-responses-count` and the rest of the API | **US$129** (more units: about US$50 per million, plan permitting) |
| Ahrefs Brand Radar (AI visibility) | US$199 per platform, US$699 all |
| **Ours: AI answer checks**, 30 questions × 3 runs a week, Claude + OpenAI + Perplexity | **about US$11–24** (Grok adds about US$12–23) |
| Ours: Search Console, Bing Webmaster, free DR, own crawler, PageSpeed, Keyword Planner | US$0 (Keyword Planner needs a Google Ads account, not spend) |
| Ours, optional: SERP data vendor for ~20 tracked searches daily, Singapore | about US$1–3 after a US$50 one-off top-up (DataForSEO; Serper similar) |

Per-answer estimates (USD, Dec 2026, including search fees and search-content tokens):

- OpenAI small model with `web_search`: about $0.012–0.02. The ChatGPT-default model costs
  $0.06–0.10.
- Perplexity Agent API at the fast effort level: about $0.003–0.006.
- Claude Haiku 5.5 with `web_search`, at most 3 searches: about $0.012–0.035.
- Grok with `web_search`: about $0.03–0.06.

A monthly cap (`AI_ANSWER_CHECKS_MONTHLY_CAP_USD`, default 40) stops the checks for the rest of
the month once spent.

## AI answer checks: how they work

- **Questions:** about 30 buyer questions in natural language, English and Chinese, written from the
  tracked searches (`seo_target_queries`). For example, "pillow for neck pain singapore" becomes
  "What's the best pillow for neck pain in Singapore?". Staff edit them on the Analytics page.
- **Engines:**
  - OpenAI: Responses API with `web_search`, forced with `tool_choice: required`, location SG.
  - Perplexity: Agent API with the `web_search` tool, location SG, effort version pinned. Sonar was
    retired on 27 Sep 2026.
  - Claude: Messages API with `web_search`, location SG, `max_uses` 3. Reuses the Claude key the
    writing tools use (`lib/ai/claude.ts`).
  - Grok: Responses API with `web_search`, location SG.

  An engine with no key is skipped and listed as "not set up".
- **Not Gemini.** The Gemini API terms forbid copying, storing or analysing grounded results
  ([terms](https://aistudio.google.com/docs/terms)). A check keeps Gemini out of the engine list.
- **What is recorded per answer:**
  - the engine, model ID, settings and date
  - the answer text (kept 90 days)
  - every **cited** URL in order, and its registrable domain
  - whether a cited URL is ours (`mpillow.com` and any subdomain)
  - whether the text names Mpillow, Mpillow Basic, Mpillow Premium or Mbolster
  - the cost in USD

  Sources an engine read but did not cite are not counted: they overstate visibility.
- **Metrics:**
  - **AI answer share:** answers citing us ÷ answers, per engine, as a 4-week rolling share with a
    bootstrap interval by question.
  - **Mention share:** the same, for brand mentions.
  - **Citations and cited pages:** citation links to our domain, and the distinct pages cited. This
    is the shape of Ahrefs' `ai-responses-count`, but counted over our questions, not Ahrefs'
    prompt set.
  - **Competitor domains:** the domains cited most in answers that do not cite us.
- **Honest limits:**
  - API answers are not the consumer apps' answers. In one study, the API with Google organic
    results recovered only 26–28% of the pages ChatGPT cited, but about half of the sites. So
    track domains, not exact URLs.
  - Answers vary from run to run. Three runs a week with a 4-week rolling share keeps the margin
    near ±5 points at 10% visibility. A weekly move under about 5–10 points is noise.
  - Rank order inside an answer is noise, so position is not tracked.

## Data model (new tables, admin-only RLS, writes via service role)

Built in phase 1 (`supabase/migrations/20261204100000_seo_free_sources.sql`):

- `seo_source_runs (source, ran_at, ok_at, note)`: when each weekly source last ran and last
  succeeded. A failed week is retried the next day.
- `seo_authority_snapshots (date, provider, target, metric, version, value)`: Ahrefs DR (from the
  search-visibility plan, never built).
- `seo_competitors (domain, label, active)`: competitor domains whose DR is tracked. Staff add and remove
  them on Analytics (phase 2); at most 20.
- `seo_backlinks (via, source_url, target_url, source_host, anchor, first_seen, last_seen)`: Bing's
  links into our pages. A Bing link is lost when its `last_seen` is 13 days or more before Bing's latest pull (two
  weekly pulls missed); phase 2 also stores `via = 'gsc_csv'` and `via = 'referral'`, which are never lost.
- `seo_keyword_metrics (date, keyword, source, country, language, impressions, broad_impressions)`:
  Bing's weekly impressions for each tracked search, Singapore market (`sg`, `en-SG`).
- `seo_bing_crawl_issues (seen_on, url, http_code, issues[], in_links)`: one snapshot per weekly pull.
- `seo_site_audits (url, in_sitemap, status_code, location, title, issues jsonb, audited_at,
  attempted_at, error)`: our own crawl, one row per sitemap URL, each issue with its first-seen date.
- `seo_page_speed (date, url, strategy, lab_*, field_*, lighthouse_version)`: PageSpeed Insights, mobile.
- Bing query and page stats go into the existing `seo_daily_metrics` with `source = 'bing_web'`.

Planned for the parked slices:

- `seo_ai_prompts (id, prompt, locale, target_query, active, created_at)`.
- `seo_ai_answers (id, week, prompt_id, engine, run_no, model, location, ran_at, status, answer_text,
  mentions_brand, cites_own, cost_usd, error)`, unique on `(week, prompt_id, engine, run_no)`.
- `seo_ai_citations (answer_id, ord, url, domain, is_own)`.
- Keyword Planner: adds `avg_monthly_searches`, `competition_index` and bid columns to
  `seo_keyword_metrics` with `source = 'google_ads'`.
- `seo_serp_snapshots (date, query, geo, rank, url, domain, kind)` and
  `seo_serp_features (date, query, geo, feature, cites_own)` (slice 08 only).
- Views for agents, `seo_agent_*` (slice 09).

## Schedule

All of it runs in the existing `results-sla` cron (Vercel Hobby allows 2 crons; both are taken),
at 02:00 UTC (10:00 Singapore time), each job inside its own time limit like the Search Console backfill.

| When | Job |
|---|---|
| Daily | Search Console (built), URL inspection (built); AI answer checks (parked): the day's share of the week's queue |
| Weekly (7 days after the last success; a failure retries the next day) | Free DR for us and competitors; Bing query and page stats, backlinks, crawl issues, keyword impressions; PageSpeed for 5 key pages |
| Daily, each page at most weekly | Site audit: sitemap pages not audited in the last week, inside 45 s, on production only |
| 25th (Keyword Planner, parked) | Keyword volumes |
| Daily (slice 08, if approved) | SERP snapshots for tracked searches |

Weekly data is at most a week old at the agents' month-start runs (Content on the 1st and 15th,
Competitive Intelligence on the 2nd, SEM on the 4th, Marketing Lead on the 5th, SEO on the 12th).

## Calculation rules (phase 2)

One definition each, used by the Analytics panels (TypeScript) and the agents' views (SQL), and pinned by
tests so the two cannot drift:

- **Referring domain**: `source_host` lower-cased, leading `www.` dropped, counted once across Bing, the
  Search Console Links export and referral visits. Our own domains, Shopify, payment and sign-in pages,
  webmail, app ids and AI assistants never count (`isExcludedHost`); they are skipped on write and purged
  daily.
- **Bing's latest pull**: the later of the newest Bing `last_seen` and the date of Bing's last successful
  run, so a pull that returned no links still ages the rest.
- **Lost**: a Bing link 13 days behind that pull; a domain when all its Bing links are lost and no other
  source saw it after its newest Bing link. Export and referral links are never lost.
- **DR change**: against the latest snapshot at least 28 days older, shown with "Domain Rating by Ahrefs"
  linked to ahrefs.com next to every figure.
- **Striking distance**: Search Console query rows over the 28 days ending on the latest stored date,
  impression-weighted position 8 to 20, at least 10 impressions; tracked searches by exact match.
- **Open site issues**: pages still in the sitemap; duplicate titles (trimmed, case ignored, status 200,
  two or more pages) as an issue of their own. Page speed ratings follow web.dev.

## Agents: who reads what (phase 2)

The views come with the calculation layer, so agents read computed numbers, not raw rows. The
`seo_agent_ai_*` and `seo_agent_serp_share` views wait for the parked paid slices (02, 08). Agents keep running on their own schedules. They read the `seo_agent_*` views with SELECT (manual
§3 allows SELECT and aggregates) and never call these APIs.

| Agent (run) | Reads | Replaces |
|---|---|---|
| SEO (12th, 9:24) | `seo_agent_authority` (DR), `seo_agent_ai_share_monthly`, `seo_agent_ai_competitors_monthly`, `seo_agent_tracked_queries_monthly` (Search Console position per tracked search), `seo_agent_backlinks_monthly` + `seo_agent_backlinks_new`, `seo_agent_site_audit_open` | Its own DR call (no key in its session, so DR is empty today), web-search positions (not Singapore Google), manual checks of whether a prospect now links |
| Content (1st and 15th, 10:23) | `seo_agent_ai_prompt_gaps` (questions where competitors are cited and we are not), `seo_agent_striking_distance` (positions 8–20 with impressions), `seo_agent_keyword_volumes` | "Volume × intent ÷ difficulty from public signals (estimate)" |
| SEM (4th, 8:12) | `seo_agent_keyword_volumes` (volume and CPC range) | `est_monthly_searches` from public signals |
| Competitive Intelligence (2nd, 8:16) | `seo_agent_ai_competitors_monthly`, `seo_agent_authority` for competitors, `seo_agent_serp_share` (slice 08) | — |
| Marketing Lead (5th, 9:19) | Headline: AI answer share and organic clicks, month on month | — |

Agents only report and draft. They suggest new questions, keywords or competitors under
"Decisions". Staff add them on the Analytics page, and the next run measures them.

## Out of Scope

- Paying for Ahrefs' API or Brand Radar. If the owner later buys Lite, `ai-responses-count` can
  be added beside our checks as a cross-check, not instead of them.
- Scraping Google, ChatGPT, Gemini, Copilot or Ahrefs, or reverse-engineering Ahrefs' private
  endpoints.
- Gemini grounding (its terms forbid storing or analysing results).
- Traffic estimates for competitors, and full competitor keyword lists.
- Showing any of this on the public site. Free DR data may be shown with its credit; paid vendor
  data is for internal use.

## Further Notes

- Search Console's Generative AI report added clicks and CTR on 1 Dec 2026. Check the
  existing importer (`lib/seo-metrics/csv-import.ts`) against a fresh export, and store clicks too.
- Bing's AI Performance report and Google's Generative AI report have no API (checked Dec 2026).
  When either gets one, replace the CSV upload with ingest.
- Ahrefs Free's Firehose (real-time web mentions) is listed as free. Check it before slice 05: it
  could replace part of the SEO agent's monthly mention sweep.
- Google is suing SerpApi over scraping. A SERP data vendor carries that legal and supply risk,
  which is why slice 08 waits for the owner.

## Glossary to add to `CONTEXT.md` (Marketing) when slice 02 lands

**AI answer check** (one question asked of one engine once), **AI answer share**, **Mention
share**, **Tracked question**, **Competitor domain**, **Referring domain**.
