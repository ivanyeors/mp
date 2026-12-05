# Slice 04 — Select one or many, and act on them from one bar

Type: AFK
Parent: `.claude/PRD-media-library-redesign/media-library-redesign-prd.md` (HMW 2, 4, 6)
Blocked by: 01 (grid, list, library tab), 03 (bulk API, export building blocks)

## What to build

### Selection

- Pure selection model in `lib/media-assets/selection.ts` (no React): toggle one, range from
  the last toggled to this one over the **current filtered order**, select all ids given,
  clear, and prune to the ids still visible after a filter change.
- Every grid card and list row gets a checkbox. It shows on hover, on keyboard focus within
  the card, on touch devices, and on every card once anything is selected. Clicking the
  checkbox selects; clicking the card still opens the detail sheet, unless something is
  selected, in which case a click toggles (like Google Photos). Shift-click on a checkbox
  selects the range.
- Keyboard: Space on a focused card toggles it; Esc clears; Ctrl/⌘+A selects every file
  matching the filters (only when focus is in the library, not in a text field).
- The cards are a plain list; each card's checkbox is labelled with the file's name
  ("Select hero.webp") and carries its selected state; a visually hidden `role="status"`
  region announces "12 selected". No grid role: see the PRD's research note.
- Changing a filter keeps the selection of files still shown and drops the others.
- The list view's header checkbox selects the visible files; when that's fewer than every
  match, a line offers "Select all 214 matching". The grid has the same line in the bar.

### Selection bar (`library/selection-bar.tsx`)

Floating at the bottom of the library (fixed above the safe area on phones), shown when one
or more files are selected: "12 selected", Clear, then:

- **Move to** ▾ — folders and Unfiled → bulk `move`.
- **Tag** ▾ — add a tag (type or pick a known one) or remove one of the tags the selection
  carries → bulk `add_tags` / `remove_tags`.
- **Copy URLs** — one hosted URL per line (Drive URL for files without one); toast "Copied 12
  URLs".
- **Download** — zip of the selected images via `collectZipEntries` + `buildZip`, named
  `mpillow-media-YYYY-MM-DD.zip`; progress in the bar ("Downloading 4 of 12"); a toast lists
  what was skipped (Drive links). Over 300 files: disabled with a tooltip naming the cap.
- **Export list** — CSV of the selection via `assetsToCsv`. With nothing selected, the
  toolbar has "Export list" for every file matching the filters.
- **Delete** — confirm dialog: "Delete 12 files permanently? This can't be undone." When some
  are in use (known from the page's usage map), the dialog says "9 unused will be deleted. 3
  are in use and will be kept" with the in-use names listed, and the button reads "Delete 9".
  The response's `skipped` list is what the toast reports.
- After each action the grid updates in place, and the selection clears after Delete and
  Move.
- On phones, the actions after Clear sit in a "More" menu so the bar fits on one line.

## Acceptance criteria

- [ ] `selection.ts`: range over the filtered order (including backwards), select-all of
      filtered ids, prune on filter change (vitest).
- [ ] A component test: selecting two cards and choosing Move to → a folder sends one bulk
      request with both ids and the folder id, and the cards show the new folder in list view.
- [ ] A component test: Delete with one used and two unused files shows "Delete 2" and lists
      the used file; after the request the two disappear and the toast names the kept one.
- [ ] Copy URLs writes one URL per line to the clipboard (component test with a fake
      clipboard).
- [ ] Download builds a zip of the selected images only and names the skipped Drive files
      (component test with fake fetch; check the zip entry names).
- [ ] Keyboard: Space toggles a focused card, Esc clears, ⌘/Ctrl+A selects all matching and
      doesn't fire inside the search box.
- [ ] Screenshots on sample data: 5 selected in grid (desktop light + dark), the delete
      confirm with an in-use split, the bar on phone.

## Checks

```bash
pnpm test lib/media-assets app/\[lang\]/settings/media
.claude/skills/preview/preview shoot "/settings/media" --click "<checkbox name>"
```
