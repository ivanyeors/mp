# Account home: vertical slices (issues)

A breakdown of the PRD (`../account-home-prd.md`). Each slice can be shown working by itself.

- **Tracker:** not filed on GitHub.
- **Owner decisions:** settled 2026-12-19 (the PRD's *Owner decisions*).
- **Branches:** each slice on `prd/account-home/<NN>-<slug>`, merged into
  `claude/sharp-goodall-ir77oz`; one pull request for the whole PRD, shown to the owner before
  merge.

## Slices

| # | Title | Type | Status | Blocked by |
|---|-------|------|--------|------------|
| [01](01-glossary-and-adr.md) | Glossary, ADR 0069, loyalty PRD amendment | AFK | built | none |
| [02](02-points-and-data.md) | Data, wash schedule and the six point kinds | AFK, owner review (`supabase/`, Points) | specified | 01 |
| [03](03-page-shell.md) | The page without the sidebar, on the data we have, and the copy check | AFK | specified | 01 |
| [04](04-care-calendar.md) | Care calendar, wash day, Add to calendar | AFK | specified | 02, 03 |
| [05](05-sleep-log.md) | Sleep log and the firmness nudge | AFK | specified | 02, 03 |
| [06](06-your-reviews.md) | Your reviews tile and the Google step | AFK | specified | 02, 03 |
| [08](08-pillow-year.md) | Up next, Your pillow year, This month, Ways to earn, Stamps | AFK | specified | 02, 03 |
| [09](09-several-people.md) | Several people: the Showing row | AFK | specified | 04, 05, 06, 08 |

There is no slice 07: visit points are in 02 (the grant on *Attended*) and 03 (the "+50 when you
attend" line).

## Waves

- **Wave 1:** 02 and 03 in parallel (no files in common).
- **Wave 2:** 04, 05, 06 and 08 in parallel. Each owns its own files under
  `components/account/home/` and adds one line to `app/[lang]/account/page.tsx`, and its own
  preview fixture file.
- **Wave 3:** 09, then the final screenshots for the owner.

```mermaid
graph TD
  s01[01 Glossary and ADR]
  s02[02 Data and points]
  s03[03 Page shell]
  s04[04 Care calendar]
  s05[05 Sleep log]
  s06[06 Your reviews]
  s08[08 Pillow year]
  s09[09 Several people]
  s01 --> s02
  s01 --> s03
  s02 --> s04
  s03 --> s04
  s02 --> s05
  s03 --> s05
  s02 --> s06
  s03 --> s06
  s02 --> s08
  s03 --> s08
  s04 --> s09
  s05 --> s09
  s06 --> s09
  s08 --> s09
```

## Every slice

- Read the PRD, this slice, and the mockups it names in `../design/` (open them in a browser).
- Code rules in `CLAUDE.md`: no comments but `ponytail:`, no React effects outside `hooks/` and
  `components/ui/`, lint clean, `eslint-suppressions.json` never grows.
- Each tile reads its own data and fails on its own: a failed read hides the tile and logs.
- Run the copy check (slice 03) on what you add.
- `preview shoot /account` at desktop and phone width on the slice's sample data; read every
  screenshot and fix what looks wrong.
- Return the commands you ran and their real output.
