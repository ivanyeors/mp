# 03 — Result detail: say which build it is, and show the pair as one

Type: AFK · Blocked by: 01 · Files: `app/[lang]/settings/results/[id]/`,
`lib/results/admin/response-detail.ts`, preview results fixture

Read CONTEXT.md **Paired build** and ADR 0026 first. No change to assign,
accept, hold, cancel, pricing or emails.

## Build

- Header: a product badge beside "Result details": Mpillow (with tier when
  known) or Mbolster. Every Result, paired or not.
- Paired build: a two-item switcher directly under the header, "Mpillow" and
  "Mbolster", each with its own status, the current one marked
  (`aria-current`), the other a link to its page. It replaces the "Open the
  Mbolster / Mpillow" link; the one-sentence pair rule stays near it.
- On the Mpillow's page, an "Mbolster" summary card: status, assigned or
  suggested length, case, filling template and piece count when there is a
  mix, and a link to assign it. Staff must not need to leave the page to know
  what the Mbolster is. On the Mbolster's page, the mirror-image "Mpillow"
  summary (status, tier, size).
- The loader returns what those need (a small `paired` summary on the detail
  body) in one extra query set, and skips it for an unpaired Result.
- A companion's customer-details card shows the ANCHOR's answers, read-only,
  with a line saying they are the Mpillow's and a link to edit them there. Its
  Save must not write those values onto the companion.
- Any Mbolster (paired or not): never run the Premium Mpillow graph for it and
  never show "No suggestion. The rules need answers…". The Suggestion section
  shows the bolster's own: suggested length and its basis (the height band /
  engine pick the page already knows), or one honest line when there is none.
  "Refresh suggestion" is hidden or does the bolster equivalent, not the pillow
  call. Check `recommendation_record` is no longer written for a bolster.
- The duplicated "Status: Released / Active" field in the details card is
  confusing beside "Status: assigned" above it; label it for what it is
  (`is_final`) or fold it into the status line. Say which you chose.
- Add a Paired build to the preview results fixture if slice 02 has not.

## Acceptance

1. Loader test: a bolster Result returns no pillow suggestion, no
   `suggestion_missing`, and the engine is not called; an anchor returns its
   companion's summary; a companion returns its anchor's summary and answers.
2. Test that saving a companion does not send the anchor's answers.
3. Preview screenshots, desktop and phone: an unpaired Mpillow, a paired
   Mpillow, its Mbolster.
4. `pnpm lint` clean on touched files, suppressions not grown; existing
   results tests pass.
