# One account view: vertical slices (issues)

A breakdown of the PRD (`../customer-account-view-prd.md`). Each slice is a path through the layers
it touches and can be shown working by itself.

- **Tracker:** not filed on GitHub. All five slices are built on `claude/ecstatic-cerf-22jd7j` (2026-12-18); nothing is merged to `main`.
- **Owner decisions:** settled 2026-12-18, open questions answered the same day; one default left
  in the PRD.

## Slices

| # | Title | Type | Status | Blocked by |
|---|-------|------|--------|------------|
| [01](01-link-dropped-result.md) | Results menu: *Link customer…* on a Dropped Result, with *Who is this for?* | AFK | built, awaiting owner review | none |
| [02](02-unlink-result.md) | Unlink a Result linked by mistake, paid ones too (Order and Points follow) | AFK, owner review | built, awaiting owner review | 01 |
| [03](03-customer-page-people.md) | Customer page: each person's Results with their own status, and the account's Orders | AFK | built, awaiting owner review | 01 |
| [04](04-order-page-person.md) | Order page: who each pillow is for, with their photos and measurements | AFK | built, awaiting owner review | none |
| [05](05-profile-linked-results.md) | Profile: the account holder sees every linked Result and its photos, under its person | AFK | built, awaiting owner review | 01 |

## Dependency graph

```mermaid
graph TD
  s01[01 Link a Dropped Result]
  s02[02 Unlink]
  s03[03 Customer page by person]
  s04[04 Order page person and photos]
  s05[05 Profile linked Results]
  s01 --> s02
  s01 --> s03
  s01 --> s05
```
