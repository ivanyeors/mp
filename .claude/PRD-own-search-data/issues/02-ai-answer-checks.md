# Slice 02 — AI answer checks: questions, engines, weekly queue, spend cap

Type: AFK + OPS
Parent: PRD `own-search-data`
Triage: needs-triage
This is the owner's ask: AI citations per platform, measured by us instead of Ahrefs' `ai-responses-count`.

## What to build

- Migration: `seo_ai_prompts`, `seo_ai_answers`, `seo_ai_citations` (PRD, "Data model"). Seed ~30
  questions (EN + zh-CN) written from `seo_target_queries`.
- `lib/seo-metrics/ai-answers/engines/{openai,perplexity,claude,grok}.ts`: one function each,
  `(question, settings) → { model, text, citedUrls[], costUsd }`. Official APIs only, web search on,
  location SG, model and settings pinned in one config object and stored on every row.
  - OpenAI: Responses API, `web_search`, `tool_choice: "required"`, `user_location` SG; read
    `url_citation` annotations only (not `sources`).
  - Perplexity: Agent API with the `web_search` tool, effort version pinned, `user_location` SG; read the
    `search_results` the answer's `[n]` markers point to (the prompt asks for markers).
  - Claude: Messages API, `web_search` with `max_uses: 3`, `user_location` SG; read text-block
    `citations[]`. Key from `lib/ai/claude.ts`.
  - Grok: Responses API, `web_search`, `user_location` SG; read `url_citation` annotations only (not the
    full `citations` list).
- `lib/seo-metrics/ai-answers/score.ts`: registrable domain of each URL; `is_own` for mpillow.com and
  subdomains; `mentions_brand` for Mpillow / Mpillow Basic / Mpillow Premium / Mbolster (EN and the
  Chinese brand names in use), never "Money Pillow".
- `lib/seo-metrics/ai-answers/run.ts`: on Monday enqueue (question × engine × run 1–3) for the ISO week;
  every day drain the queue inside a time limit with a few calls in parallel; stop for the month when the
  month's `cost_usd` reaches `AI_ANSWER_CHECKS_MONTHLY_CAP_USD` (default 40). An engine with no key is
  "not set up", not an error. Answer text older than 90 days is cleared.
- Chained in `results-sla`.

## Acceptance criteria

- [ ] One recorded fixture per engine normalises to the same row shape; for OpenAI and Grok, a URL that
      appears only in `sources` / `citations` and not in an annotation is NOT stored
- [ ] `is_own` is true for `https://www.mpillow.com/en-US/guides/neck-pain` and `custom.mpillow.com`, false for
      `notmpillow.com` and `mpillow.com.evil.io`
- [ ] Brand mention: "Mpillow Premium" and "MBolster" count; "money pillow" and "m pillow case" do not
- [ ] With a fake fetch, the run makes zero calls once the month's spend reaches the cap, and resumes next month
- [ ] Re-running a day does not duplicate `(week, prompt_id, engine, run_no)`; a failed call is retried on a
      later day and does not block the others
- [ ] A check fails if `gemini` (or any Google grounding endpoint) is added to the engine list
- [ ] (OPS) Keys set in Vercel; the first Monday's cron response shows answers per engine and the spend

## Limits

- Directional, not the consumer apps: track domains and share of answers, never rank inside an answer.
- Google AI Overviews / AI Mode stay on Search Console's Generative AI CSV; Copilot on Bing's AI Performance CSV.
