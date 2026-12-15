# Sleepers: vertical slices (issues)

A breakdown of the PRD (`../sleepers-prd.md`). Each slice is a path through the layers it touches
and can be shown working by itself.

- **Tracker:** not filed on GitHub.
- **Owner decisions:** four settled on 2026-12-15; see the PRD. One to confirm in slice 06.

## Slices

| # | Title | Type | Status | Blocked by |
|---|-------|------|--------|------------|
| [01](01-glossary-and-adr.md) | Glossary and ADR 0064 | AFK | specified | none |
| [02](02-schema-and-read-model.md) | Schema, backfill, and the Pillow on record per person | AFK, owner review | specified | 01 |
| [03](03-customer-page.md) | Customer page: a Pillow card per person, Name on the link, fittings assigned | AFK | specified | 02 |
| [04](04-account-who-is-this-for.md) | Account: *Who is this for?* on orders, a pillow card per person | AFK | specified | 02 |
| [05](05-points.md) | 10 points per pillow or bolster named | AFK, owner review | specified | 04 |
| [06](06-configurator-picker.md) | Configurator: Pillow for picks a Sleeper | AFK, then HITL | specified | 02 |

## Dependency graph

```mermaid
graph TD
  s01[01 Glossary and ADR]
  s02[02 Schema and read model]
  s03[03 Customer page]
  s04[04 Account]
  s05[05 Points]
  s06[06 Configurator picker]
  s01 --> s02
  s02 --> s03
  s02 --> s04
  s02 --> s06
  s04 --> s05
```
