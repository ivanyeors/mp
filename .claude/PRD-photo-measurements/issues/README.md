# Photo measurements: vertical slices (issues)

A breakdown of the PRD (`../photo-measurements-prd.md`). Each slice can be shown working by
itself. Slices 01 to 06 are the trial and change nothing customers or Staff see. Slices 07 and 08
are built only if the owner passes the trial in slice 06.

- **Tracker:** not filed on GitHub.
- **Status:** planned, not started. The owner asked for the plan only (2026-12-13).
- **Owner decisions:** consent settled (2026-12-13). One question open: the in-store side photo
  (slice 01).

## Slices

| # | Title | Type | Status | Blocked by |
|---|-------|------|--------|------------|
| [01](01-labelled-set.md) | Export the labelled set of fittings | HITL, then AFK | not started | none |
| [02](02-guessing-and-the-report.md) | Guessing baselines and the shared report | AFK | not started | 01 |
| [03](03-claude-reads-the-numbers.md) | Approach 1: Claude reads the four numbers | AFK | not started | 02 |
| [04](04-claude-marks-points.md) | Approach 2: Claude marks points, a fitted formula converts | AFK | not started | 02 |
| [05](05-body-model-marks-points.md) | Approach 3: an open-source body model marks points | AFK | not started | 02, 04 |
| [06](06-trial-verdict.md) | The verdict: one report, the owner's go or no-go | HITL | not started | 03, 04, 05 |
| [07](07-measure-at-submit.md) | Measure the Sizing photos when a Result is submitted | AFK | only if 06 passes | 06 |
| [08](08-result-page-comparison.md) | The comparison on the Result page | AFK, then HITL | only if 06 passes | 07 |

## Dependency graph

```mermaid
graph TD
  s01[01 Labelled set]
  s02[02 Guessing and the report]
  s03[03 Claude reads the numbers]
  s04[04 Claude marks points]
  s05[05 Body model marks points]
  s06{06 Verdict}
  s07[07 Measure at submit]
  s08[08 Result page comparison]
  s01 --> s02
  s02 --> s03
  s02 --> s04
  s02 --> s05
  s04 --> s05
  s03 --> s06
  s04 --> s06
  s05 --> s06
  s06 -- passed --> s07
  s07 --> s08
```
