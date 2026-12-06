# 02 — Results queue: product label, one row per Paired build

Type: AFK · Blocked by: — · Files: `app/[lang]/settings/results/results-client.tsx`,
`lib/results/` (pure grouping), `/api/mp-config/responses` only if a field is missing,
`.claude/skills/preview/fixtures/results.mjs`

Read CONTEXT.md **Paired build** and ADR 0026 first.

## Build

- Every queue row (table and any phone card layout) carries a product badge:
  Mpillow or Mbolster, from `product_type`.
- A Paired build whose two Results are both loaded shows as ONE row, the
  anchor's (`paired_build_id === id`). It carries both badges, each with that
  build's own stage (e.g. "Mpillow · Awaiting customer", "Mbolster · Needs
  assign"), and each badge links to that build's detail page. Name, gender,
  age and shoulder come from the anchor.
- Tabs and counts: a pair counts once per tab and appears in every tab either
  of its builds is in (a pair with the Mpillow assigned and the Mbolster not
  still shows under Needs assign). Search and the source/order filters match
  the pair if either build matches.
- Row actions (measured-by, location, group updates, the ⋮ menu, bulk select)
  keep acting on the anchor as they do today; nothing may silently act on the
  hidden companion. If an action only makes sense per build, leave it on the
  detail page. A companion whose anchor is not loaded stays its own row, with
  its badge and "paired with an Mpillow" text.
- Grouping is a pure function in `lib/results/` with a `*.test.ts`.
- Add a Paired build (anchor + companion, same customer, held) to the preview
  results fixture if none is there, so the preview shows the combined row.

## Acceptance

1. Grouping test: pair → one group; mixed stages → in both buckets, counted
   once each; orphan companion → own row; an ended companion (released /
   cancelled) does not hide or distort the anchor.
2. Preview screenshots, desktop and phone, of `/settings/results` showing a
   single Mpillow, a single Mbolster and a pair.
3. `pnpm lint` clean on touched files, suppressions not grown; existing
   results tests pass.
