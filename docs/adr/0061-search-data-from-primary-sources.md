# Search and AI visibility data comes from primary sources, not the paid Ahrefs API

Status: Proposed (2026-12-04). Plan: `.claude/PRD-own-search-data/`.

The owner asked for Ahrefs' AI citation counts (`/v3/site-explorer/ai-responses-count`) on the
Analytics page and asked whether the free account covers it. It does not. Ahrefs' v3 API starts at the
Lite plan (US$129 a month), and Brand Radar at US$199 a month per AI platform. The owner asked
that, if it is not free, we track what the paid API offers ourselves and keep Ahrefs' free features.

## Decision

**We measure from first-hand sources through official APIs, store dated snapshots in Supabase, and
keep Ahrefs only for what is free.**

- **AI citations:** we ask a fixed list of buyer questions through the OpenAI, Perplexity, Claude and
  (optional) Grok APIs with web search, from Singapore, three times a week. We record cited domains and
  brand mentions, and report the share of answers that cite us. Google AI Overviews and AI Mode stay
  on Search Console's Generative AI report, and Copilot on Bing's AI Performance report.
- **Not Gemini:** the Gemini API terms forbid storing or analysing grounded results.
- **No scraping, no reverse-engineering:** we do not scrape Google, ChatGPT, Copilot or Ahrefs, or
  call Ahrefs' private endpoints. It breaks their terms, risks the accounts and breaks without
  warning.
- **Ahrefs, free only:**
  - Domain Rating from the free endpoint, weekly, with its "Domain Rating by Ahrefs" credit.
  - Ahrefs Free in the browser as a manual cross-check.
- **Own-site search data is Search Console's and Bing's**, which are exact rather than estimated.
- **The platform measures; the scheduled agents read.** Agents read `seo_agent_*` views with SELECT on
  their usual runs and never call these APIs. Their sessions hold no keys, and their web searches
  are not Singapore Google results.

## Consequences

- AI visibility costs about US$11–24 a month in API calls (capped), not US$129–699.
- Our AI numbers cover our questions through the engines' APIs, not the consumer apps or Ahrefs' prompt
  set. They are directional, so we track domains and the share of answers, not rank.
- We have no competitor traffic estimates and no full competitor keyword lists. Competitor backlinks
  are partial.
- Keyword difficulty has no free source. Ours is an estimate from the DR of the top-10 domains, and
  needs a SERP data vendor (owner decision).
