# Slice 10 — Later: Common Crawl referring domains

Type: AFK
Parent: PRD `own-search-data`
Triage: needs-triage (only if slice 05 shows too few links to judge competitors)

## What to build

- A quarterly GitHub Actions job (not a Vercel function: it streams ~8 GB) that reads the latest Common
  Crawl domain-level web graph, finds the IDs of our domain and the competitor list, keeps the edges into
  them, and writes referring-domain counts and lists to Supabase.
- Gives a domain-level link intersect (domains linking to competitors but not to us) for the SEO agent.

## Acceptance criteria

- [ ] On a small fixture graph, the job returns exactly the in-links of the target domains
- [ ] The job fails loudly (no partial write) if a download is cut off

## Limits

- Domain level only: no anchors, no nofollow, and a small Singapore site is undercounted.
