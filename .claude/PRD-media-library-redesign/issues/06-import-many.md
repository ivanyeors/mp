# Slice 06 — Add many files at once: drop, paste, queue, and stop on duplicates

Type: AFK
Parent: `.claude/PRD-media-library-redesign/media-library-redesign-prd.md` (HMW 3, 5)
Blocked by: 01 (`add-media-menu.tsx`, library tab), 02 (409 on a known `content_sha256`)

## What to build

Owns `add-media-menu.tsx`, a new `library/upload-queue.tsx`, `lib/media-assets/upload-queue.ts`
(pure queue model) and `lib/media-assets/upload-image.ts`.

### Add media menu

"Add media" ▾ → **Upload files** (file input with `multiple`, `accept="image/*"`), **Select
from Drive** (today's dialog), **Paste a Drive link** (today's paste box, in a small dialog
instead of a permanent panel on the page). Uploads and Drive imports land in the folder
being viewed (none for All media and Unfiled).

### Drop and paste anywhere

- Dragging files over the library tab shows a full-area drop target ("Drop to upload to
  Campaign-24" / "to the library"); dropping queues every image file and says how many were
  not images.
- Pasting image files (⌘/Ctrl+V) while the library tab is focused and no text field has
  focus queues them.

### Upload queue

- Pure model in `upload-queue.ts`: states `hashing → uploading → done | duplicate | failed`,
  retry, dismiss, counts. Three uploads at a time.
- Before uploading, hash the **original** file in the browser (`crypto.subtle.digest
  ("SHA-256")`) and send it as `content_sha256`, before any resize in `uploadImage`.
- Upload with progress (XMLHttpRequest `upload.onprogress`), keeping today's resize of files
  over 4 MB and its error messages.
- `uploadImage` (slice 02 review) already resolves a 409 as the existing asset with
  `existing: true`, which the image picker and campaign field rely on; keep that default and
  give the queue a way to see the 409 itself (an option or a lower-level function).
- A 409 from the server puts the row in `duplicate`: "Already in the library as
  "Hero.webp"" with **Use existing** (opens that asset, row done) and **Upload anyway**
  (re-sends with `allow_duplicate=1`).
- Queue panel: bottom-right card on desktop, bottom sheet on phone; header "Uploading 3 of
  8" → "8 uploaded · 1 already in library · 1 failed"; per-row thumbnail, name, progress bar,
  error text and Retry; "Clear finished". Errors are announced in a `role="status"` region.
- New assets appear in the grid as each finishes (no full reload), at the top under
  Newest.
- Select from Drive: imports into the current folder; when every file fails, the dialog
  shows the errors inside it rather than only toasts.

## Acceptance criteria

- [ ] `upload-queue.ts`: at most three uploading at once; retry moves failed → hashing;
      counts per state (vitest).
- [ ] `content_sha256` sent with an upload is the SHA-256 of the original file even when it
      was resized before upload (vitest with a >4 MB fixture or a stubbed resize).
- [ ] Component test: dropping three files (two images, one PDF) queues two and says one
      wasn't an image.
- [ ] Component test: a 409 shows "Already in the library" with both buttons; Upload anyway
      re-sends with `allow_duplicate=1`; Use existing opens the existing asset.
- [ ] Uploads while viewing a folder send its `folder_id` (and the server stores it: extend
      `POST /api/media` to accept an optional `folder_id`, validated).
- [ ] Screenshots on sample data: the drop target over the grid, the queue with one done,
      one uploading, one duplicate, one failed (desktop light + dark, phone). Use a fixture
      or a dev-only state as needed; don't ship test-only UI.

## Checks

```bash
pnpm test lib/media-assets app/\[lang\]/settings/media
```
