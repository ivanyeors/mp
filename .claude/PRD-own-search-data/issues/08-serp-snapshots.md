# Slice 08 — SERP snapshots and a difficulty estimate (owner decision first)

Type: HITL
Parent: PRD `own-search-data`
Triage: needs-triage
Blocked by: 01, and the owner's decision below.

## Decision for the owner

Use a SERP data vendor for the ~20 tracked searches, daily, on google.com.sg? About US$1–3 a month after
a US$50 one-off top-up (DataForSEO; Serper is similar). The vendor scrapes Google, and Google is suing
SerpApi over this, so there is legal and supply risk on the vendor's side. Without it we keep Search
Console positions (our own rank only) and the SEO agent's directional web searches.

## What to build (if approved)

- `seo_serp_snapshots` / `seo_serp_features` (PRD, "Data model"): top 10 organic results, AI Overview present
  and whether it cites us, AI Mode citations, People Also Ask, local pack.
- Competitor share of the top 10 across tracked searches (Rank Tracker's share of voice).
- **Mpillow difficulty estimate** per search: from the free DR (slice 01) of the top-10 domains (median, and
  how many are forums or marketplaces), labelled "estimate". Only domains seen in our tracked results.

## Acceptance criteria

- [ ] Fixture SERPs store rank, domain and kind; AI Overview citing us is detected from its references
- [ ] Difficulty estimate is monotonic in a fixture (higher top-10 DR → higher estimate) and shown as "estimate"
- [ ] The vendor key is optional: with none, nothing runs and the panel says so
