# Slice 05 — Detail panel, single-file actions, and deletes that can't surprise anyone

Type: AFK
Parent: `.claude/PRD-media-library-redesign/media-library-redesign-prd.md` (HMW 1, 4, 6)
Blocked by: 01 (`library/asset-detail-sheet.tsx`, `library/asset-actions-menu.tsx`, dialogs)

## What to build

Owns `library/asset-detail-sheet.tsx`, `library/asset-actions-menu.tsx` and the replace and
delete dialogs. Don't change the grid, list or selection files.

### Detail panel (right sheet)

- **Preview** as today (image, Drive embed for video/PDF).
- **File facts**, read-only: kind, dimensions, file size, type (MIME), added (date) and by
  whom (`created_by` → admin user's name when set; nothing fills it today, so this slice
  sets `createdBy` from the session in `POST /api/media` and the Drive import route),
  folder, Drive source with "Open in Drive".
- **Edit**: name, alt text (images; with a hint "Describe what's in the photo for people who
  can't see it"), folder, tags. A tag typed but not yet added is added on Save or blur, not
  lost. Changing tag order isn't a change. Save stays disabled until something changed.
- **Unsaved edits**: closing the sheet with changes asks "Discard changes?" (Keep editing /
  Discard).
- **Used in**: every row is a link to where it's used, with a readable label: product name
  (not "Product 1a2b3c4d"), variant's product and option, category, partner, blog title,
  landing slot, page-builder section, slide-in, campaign. Build links with the current
  locale, not a hard-coded `/en-US`. Fix the labels in `lib/media/image-usages.ts` by
  selecting the names alongside the ids.
- **Actions**: Download (the hosted file, as `<name>.webp`; Drive files open in Drive), Copy
  URL (accessible name "Copy URL"), Replace everywhere (when used), Re-import from Drive,
  Delete.
- ←/→ move to the previous/next file in the current filtered order (not while typing in a
  field).

### "⋯" menu on a card or row (`asset-actions-menu.tsx`)

Open, Download, Copy URL, Open in Drive (if from Drive), Replace everywhere (if used),
Delete. Same handlers as the sheet.

### Safe single actions

- **Delete, unused**: confirm "Delete "Hero.webp" permanently? This can't be undone."
  Buttons: Cancel / Delete file. (Today it deletes on one click.)
- **Delete, used**: the in-use dialog's title follows the kind ("Image in use", "Video in
  use", "PDF in use"); "Replace first" only appears when there's another asset of the same
  kind to replace it with; "Delete anyway" says what breaks ("3 places will show a missing
  image").
- **Replace everywhere**: clicking a candidate selects it; a confirm step reads "Replace in 3
  places with "Hero-2026.webp"?" before anything is written. Candidates of the same kind,
  with search.
- **Re-import from Drive** writes the new bytes to a new storage path and repoints uses
  (replace-everywhere old URL → new URL), then removes the old file, so the one-year cache
  on the old URL can't serve stale bytes. Same asset id.
- Drive paste-link import of a file already in the library opens that asset's detail sheet
  (today the toast says it does, and it doesn't). Coordinate: the paste-link UI lives in
  `add-media-menu.tsx` (slice 06's file); expose an `openAsset(id)` from the library tab and
  call it there — a one-line change in that file.

## Acceptance criteria

- [ ] Component test: closing the sheet with an edited name asks to discard; Keep editing
      leaves the sheet open with the edit.
- [ ] Component test: typing a tag and pressing Save (no Enter) saves the tag.
- [ ] Component test: Delete on an unused file asks first; Cancel sends no request.
- [ ] Component test: Replace everywhere asks before writing; Cancel sends no request.
- [ ] Usage labels: a product image use reads as the product's name; a variant use names
      the product and option (vitest on the usage resolver with fixture rows).
- [ ] Re-import writes a new path, repoints uses, removes the old object (vitest with the
      existing Drive/storage doubles).
- [ ] `created_by` is set for uploads and Drive imports, and the sheet shows the name.
- [ ] Every icon-only button in the sheet and the menu has an accessible name (test by role
      and name).
- [ ] Screenshots on sample data: sheet for a used image (desktop light + dark, phone), the
      delete confirm, the replace confirm.

## Checks

```bash
pnpm test app/\[lang\]/settings/media lib/media lib/media-assets
.claude/skills/preview/preview shoot "/settings/media" --click "<a card's name>"
```
