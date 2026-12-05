# Slice 01 — Page shell, sample data, and a library you can see at a glance

Type: AFK
Parent: `.claude/PRD-media-library-redesign/media-library-redesign-prd.md` (HMW 1)
Blocked by: none

## What to build

Split the 1,700-line `app/[lang]/settings/media/media-client.tsx` into the layout below, and
make the library the first thing on the page. Behaviour that isn't named here (detail sheet,
replace, delete dialog, Drive dialogs, slot picker) moves into its own file and keeps
working as it does today; later slices redesign those parts.

Files (later slices own the ones marked, so keep them separate):

```
app/[lang]/settings/media/
  page.tsx                      server: seed as today
  media-page.tsx                shell: h1 "Media", Add media menu, tabs from ?tab=
  add-media-menu.tsx            (slice 06) Upload / Select from Drive / Paste a Drive link:
                                today's upload and Drive behaviour moved behind one menu
  library/library-tab.tsx       loads assets, folders, usage; holds filter state
  library/folder-rail.tsx       All media, Unfiled, each folder with counts; + New folder;
                                rename and delete per folder (delete calls the existing
                                DELETE /api/media-folders/[id]; its files become Unfiled)
  library/library-toolbar.tsx   search, kind, usage, tag, sort, grid/list toggle, chips
  library/asset-grid.tsx        cards (slice 04 adds checkboxes here)
  library/asset-table.tsx       list view (slice 04 adds checkboxes here)
  library/asset-actions-menu.tsx (slice 05) the single-file actions in a "⋯" menu
  library/asset-detail-sheet.tsx (slice 05) moved as-is
  library/*-dialog.tsx          replace and delete dialogs, moved as-is
  landing/landing-images-tab.tsx slots + slot picker (picker gains a search box)
lib/media-assets/library-view.ts pure filter / search / sort / counts
```

The page:

- **Header**: h1 "Media" and the "Add media" button (a menu). Tabs "Library" and "Landing
  images", the active one in `?tab=` (default library). Slice 07 adds "Duplicates".
- **Folder rail** (≥lg, left, sticky): "All media", "Unfiled", then folders A–Z, each with its
  file count; "+ New folder" opens an inline field with a real label. Each folder has a menu
  with Rename (a dialog, not `window.prompt`) and Delete (confirm naming how many files go to
  Unfiled). Below lg the rail becomes a labelled select at the start of the toolbar.
- **Toolbar** (sticky under the header): search placeholder "Search name, alt text or tag",
  matching name, alt text and tags, case-insensitive. Kind (All, Images, Videos, PDFs, Links),
  Usage (All, In use, Unused, Missing alt text), Tag, Sort (Newest, Oldest, Name A–Z, Name Z–A,
  Largest, Smallest, Recently used), and a grid/list toggle remembered in `localStorage`.
  Under it: "214 files" and a removable chip per active filter plus "Clear filters". Below md,
  Kind/Usage/Tag/Sort fold into a "Filters" sheet with the active count on its button.
- **Grid card**: a real `button` (keyboard focus, visible ring) opening the detail sheet;
  thumbnail or kind icon; uses badge ("3 uses" / "Unused"); name; a meta line
  "2400×1600 · 312 KB" for images, "PDF · Drive link" for others. The "⋯" menu replaces
  today's hover overlay and is reachable by keyboard and visible on touch.
- **List view**: thumbnail, name, kind, dimensions, size, folder, tags, uses, added; header
  clicks change the sort.
- **Empty states**: empty library ("No media yet" + Add media), no matches ("No files match"
  + Clear filters).
- **Usage fix**: `/api/media/usage` also returns uses by asset id, so a Drive video or PDF with
  no hosted URL counts as used without opening it first.
- **Sample data**: `.claude/skills/preview/fixtures/media.mjs` with made-up assets: about 30
  images across 3 folders and Unfiled, tags, 3 Drive videos, 2 PDFs, 1 link; widths, heights
  and byte sizes; several referenced by `product_images` / `blog_posts` rows so some show as
  used; two with no alt text. Slice 02 adds duplicate rows in its own fixture file.

## Acceptance criteria

- [ ] `library-view.ts` filters by folder (incl. Unfiled), kind (incl. link), usage (incl.
      Missing alt text), tag, and search over name, alt text and tags; sorts by every option
      above; returns counts per folder. A vitest covers each, including search hitting a tag
      but not the name, and Largest putting a null `byte_size` last.
- [ ] The library tab is the default and appears above the fold on desktop and phone; landing
      slots render under `?tab=landing` and setting, resetting and picking a slot still work
      (existing tests pass; the slot picker filters by name).
- [ ] Folder create, rename (dialog) and delete (confirm) work from the rail; no
      `window.prompt` or `window.confirm` remains in the media page.
- [ ] Grid cards and the "⋯" menu are reachable and operable by keyboard; every icon-only
      button has an accessible name. A test renders the grid and finds each card by role
      `button` and each menu trigger by name.
- [ ] A Drive video with no `hosted_url` that a consumer uses shows "1 use" on first load
      (test on the usage route or the page).
- [ ] No input in the toolbar collapses: at 900px wide (sidebar open) every control shows its
      label or placeholder in full (screenshot).
- [ ] Existing media tests pass (`app/[lang]/settings/media/__tests__`), and
      `components/settings/settings-mobile.check.ts` is updated to the new file that carries
      the touch-visible actions, still asserting what it asserted.
- [ ] Screenshots on sample data: library grid, library list, landing tab, empty-filter state;
      desktop light at 1440, desktop dark at 1440, desktop at 900, phone.

## Checks

```bash
pnpm test app/\[lang\]/settings/media lib/media-assets lib/media
pnpm checks components/settings/settings-mobile.check.ts
.claude/skills/preview/preview shoot "/settings/media" "/settings/media?tab=landing"
```
