# Slice 09 — Agents read the data

Type: AFK
Parent: PRD `own-search-data`
Triage: needs-triage
Blocked by: 01, 02 (views for 04–08 are added in the same pull request as each of those slices)

## What to build

- Migration: read-only views for the scheduled agents, aggregates only, no customer rows:
  `seo_agent_authority`, `seo_agent_ai_share_monthly`, `seo_agent_ai_competitors_monthly`,
  `seo_agent_ai_prompt_gaps`, `seo_agent_tracked_queries_monthly`, `seo_agent_striking_distance`;
  later `seo_agent_backlinks_monthly`, `seo_agent_backlinks_new`, `seo_agent_keyword_volumes`,
  `seo_agent_site_audit_open`, `seo_agent_serp_share`. `security_invoker`, no grants to anon/authenticated.
- `company/manual.md` §3: replace "Google Analytics and Search Console are NOT connected yet" with the list of
  `seo_agent_*` views; say agents read them and never call Ahrefs, OpenAI, Perplexity, Bing or Google APIs.
- `company/agents/seo.md`: DR from `seo_agent_authority` (with its credit); tracked-search status from
  `seo_agent_tracked_queries_monthly` and AI share; mark a prospect Won when its domain appears in
  `seo_agent_backlinks_new`. Propose OKR seo-5 "AI answer share" (baseline from the first month).
- `company/agents/content.md`: gaps from `seo_agent_ai_prompt_gaps` and `seo_agent_striking_distance`;
  volume from `seo_agent_keyword_volumes` instead of "estimate".
- `company/agents/sem.md`: `est_monthly_searches` and bids from `seo_agent_keyword_volumes`, source named.
- `company/agents/compintel.md`, `company/agents/mkt.md`: the competitor and headline views.
- The SEO playbook (`.claude/skills/seo-monthly-report/SKILL.md`, on `claude/seo-strategies-2026-93s01x`, not
  on main): step 6 reads `seo_agent_serp_share` when present; step 8 reads DR from the view instead of calling
  Ahrefs. Merge it to main first; re-upload the dashboard copy as the playbook says.
- `lib/company/seo-views-sql.test.ts`, the same pattern as `fin-orders-sql.test.ts`: every `seo_agent_*` name
  and column quoted in `company/**/*.md` exists in the migrations.
- After merge: run the `company-sync` skill. No scheduled task changes: the loaders find files by name.

## Acceptance criteria

- [x] The SQL test fails when an agent file names a view or column that no migration creates
- [x] No view exposes customer columns (email, phone, name, address, measurements): a check over the view SQL
- [ ] `company-sync` reports every changed file matching in Drive
- [ ] The SEO agent's next run (12th) reports DR from the views, with no "no Ahrefs key" data gap (AI answer
  share waits for parked slice 02)
