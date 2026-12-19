# Record a Dropped Result as paid in store: vertical slices (issues)

A breakdown of the PRD (`../dropped-result-paid-in-store-prd.md`).

- **Tracker:** not filed on GitHub. Both slices are built on `claude/ecstatic-mccarthy-wiryec`
  (2026-12-19); nothing is merged to `main`.
- **Owner decisions:** settled 2026-12-19.
- **Money:** slice 01 changes how an Order is made and marked paid. It gets the `reviewer`
  subagent and the owner's review before merge (`.claude/rules/money.md`).

## Slices

| # | Title | Type | Status | Blocked by |
|---|-------|------|--------|------------|
| [01](01-record-paid-in-store.md) | Server: record a *Did not pay* or *Saved, not bought* Result as paid in store | AFK, money | built | none |
| [02](02-link-dialog-and-row-menu.md) | The link popup's *Paid in store* option, and *Record in-store payment…* in the row menus | AFK | built | 01 |

## Dependency graph

```mermaid
graph TD
  s01[01 Record paid in store: route and settlement]
  s02[02 Link popup option and row menu]
  s01 --> s02
```
