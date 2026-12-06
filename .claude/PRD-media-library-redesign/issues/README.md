# Media library redesign — slices

Parent: `../media-library-redesign-prd.md`. All AFK; the one owner step is applying slice
02's additive migration.

| # | Slice | Blocked by | Owns |
|---|-------|------------|------|
| 01 | Page shell, sample data, library you can see at a glance | — | page split, folder rail, toolbar, grid, list, landing tab, `library-view.ts`, `fixtures/media.mjs` |
| 02 | Content fingerprints, duplicate groups, merge (server) | — | migration, `fingerprint.ts`, `duplicates.ts`, `merge.ts`, upload 409, replace-everywhere on items/overlays, glossary, `fixtures/media-duplicates.mjs` |
| 03 | Bulk actions API, export building blocks | — | `bulk.ts` + route, `export.ts` (CSV, zip), `fflate` |
| 04 | Select one or many, selection bar | 01, 03 | `selection.ts`, checkboxes in grid/list, `selection-bar.tsx` |
| 05 | Detail panel, single actions, safe deletes | 01 | detail sheet, actions menu, dialogs, usage labels, re-import path |
| 06 | Import many: drop, paste, queue, duplicate stop | 01, 02 | `add-media-menu.tsx`, upload queue, `upload-image.ts` |
| 07 | Duplicates tab | 01, 02 | `duplicates/`, tab in shell |

## Waves

```mermaid
graph TD
  s01[01 Shell] --> s04[04 Select many]
  s03[03 Bulk + export core] --> s04
  s01 --> s05[05 Detail + safe actions]
  s01 --> s06[06 Import many]
  s02[02 Fingerprints + merge] --> s06
  s01 --> s07[07 Duplicates tab]
  s02 --> s07
```

1. **Wave 1, in parallel**: 01, 02, 03 (02 and 03 don't touch the page).
2. **Wave 2, in parallel** from the wave-1 integration: 04, 05, 06, 07. Each owns its own
   files; the shared touch points are `media-page.tsx` (07 adds a tab, 06 wraps the drop
   target) and `library-tab.tsx` (04 holds selection, 06 inserts new assets).
