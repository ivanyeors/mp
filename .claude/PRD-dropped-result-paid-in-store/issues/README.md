# Record a Dropped Result as paid in store: vertical slices (issues)

A breakdown of the PRD (`../dropped-result-paid-in-store-prd.md`).

- **Tracker:** not filed on GitHub. Slices 01 and 02 merged to `main` (PR 666, 2026-12-19);
  slice 03 merged (PR 670, 2026-12-19); slice 04 is on its own branch.
- **Owner decisions:** settled 2026-12-19; decision 1 replaced 2026-12-20 ("Every Dropped Result", slice 06).
- **Money:** slice 01 changes how an Order is made and marked paid. It gets the `reviewer`
  subagent and the owner's review before merge (`.claude/rules/money.md`).

## Slices

| # | Title | Type | Status | Blocked by |
|---|-------|------|--------|------------|
| [01](01-record-paid-in-store.md) | Server: record a *Did not pay* or *Saved, not bought* Result as paid in store | AFK, money | built | none |
| [02](02-link-dialog-and-row-menu.md) | The link popup's *Paid in store* option, and *Record in-store payment…* in the row menus | AFK | built | 01 |
| [03](03-left-at-the-card-step.md) | Record a *Left at the card step* Result as paid in store | AFK, money | built | 01, 02 |
| [04](04-hold-expired-no-card-hold.md) | Record a *Hold expired* Result with no card hold as paid in store | AFK, money | built | 03 |
| [05](05-finish-a-stuck-draft.md) | Finish a stuck Draft by hand, so it can be recorded as paid in store | AFK, money | built | 04 |
| [06](06-every-dropped-result.md) | Record any Dropped Result as paid in store, Cancelled and Declined included | AFK, money | built | 05 |

## Dependency graph

```mermaid
graph TD
  s01[01 Record paid in store: route and settlement]
  s02[02 Link popup option and row menu]
  s03[03 Left at the card step]
  s04[04 Hold expired, no card hold]
  s01 --> s02
  s02 --> s03
  s03 --> s04
  s05[05 Finish a stuck Draft]
  s06[06 Every Dropped Result]
  s04 --> s05
  s05 --> s06
```
