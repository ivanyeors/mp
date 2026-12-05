# PRD: Media library redesign (see, manage, import, export, de-duplicate)

Status: In build
Source: owner request (2026-12-05) with a screenshot of Settings → Media; code audit of the
current page; research on DAM and media-library products (Shopify Files, WordPress, Strapi,
Sanity, Cloudinary, Google Photos, Immich, Dropbox; sources in the research notes below).
Builds on: `.claude/PRD-media-asset-library` (registry, Drive import, folders, tags, usage,
replace-everywhere: all built). This PRD changes how Staff work with that library. It does not
change what a **Media Asset** is.

## Problem

Settings → Media holds every image, video and PDF the storefront, blogs, products and emails
use, but the page is built for one file at a time:

- **Seeing.** Nine large landing-slot cards fill the first screen; the library starts below
  the fold. The grid shows a name and a usage badge only: no size, dimensions, folder or tags,
  and no list view to compare them. Search reads the name only. Folders and tags are native
  dropdowns beside a "New folder name" box that collapses to an empty square on mid-width
  screens (the box in the owner's screenshot). The page says "image" everywhere although it
  holds video and PDF.
- **Managing many.** There is no multi-select. Moving 20 photos into a folder, tagging a
  shoot, or clearing out unused files means opening each one. Folders can't be deleted from
  the page; tags can't be renamed or removed.
- **Importing.** One file per upload, no drag-and-drop onto the page, no progress, and uploads
  ignore the folder being viewed. Drive import says "Opened the existing asset" and opens
  nothing.
- **Exporting.** Nothing: no download, no zip, no list of files and their URLs.
- **Duplicates.** Nothing stops the same photo being uploaded twice: each upload gets a new
  file name and row. There's no way to find duplicates already in the library, and no safe
  way to fold one into another: deleting a duplicate that a product overlay uses cascades the
  overlay mapping away.
- **Safety.** An unused file is deleted on one click, storage file included, with no confirm.
  Grid cards are `div`s with hover-only actions: not reachable by keyboard.

## How might we

1. **HMW let Staff see the whole library at a glance and find any file in seconds?**
   A library-first page: landing slots move to their own tab. A folder rail, a sticky toolbar
   (search over name, alt text and tags; kind; usage; tag; sort; grid or list), a result
   count, and cards that carry kind, dimensions, size and uses. A list view whose columns
   compare size, dimensions, folder, tags, uses and date.
2. **HMW let Staff act on one file or many in the same way?**
   Checkboxes on every card (shown on hover, focus and touch), Shift-click ranges, "Select all
   N matching", Esc to clear. A floating bar with the count, Clear, and Move to folder, Add or
   remove tag, Copy URLs, Download, Export list, Delete.
3. **HMW make adding files as fast as dropping them on the page?**
   One "Add media" menu (Upload files, Select from Drive, Paste a Drive link). Drop or paste
   files anywhere on the library. A queue shows each file's progress, error and retry. Files
   land in the folder being viewed.
4. **HMW get files and their details out again?**
   Download one file, or many as one zip built in the browser. Export the selection (or the
   whole filtered view) as a CSV of name, kind, URL, Drive link, alt text, folder, tags, size,
   dimensions, uses and dates. Copy many URLs at once.
5. **HMW stop duplicates coming in, and clean up the ones already here?**
   Each asset gets a **Content fingerprint**: a SHA-256 of the original file and a
   perceptual hash of its pixels. An upload or Drive import of a file already in the library
   stops in the queue with "Already in the library as X: Use existing / Upload anyway". A
   Duplicates tab groups **Same file** matches and **Looks alike** suggestions side by side,
   suggests which to keep, and **Merge** points every use at the kept asset before removing
   the rest.
6. **HMW make deleting safe without nagging?**
   Every delete names its consequence ("Delete 3 files permanently"). A selection with files
   in use splits them: unused ones go, in-use ones are skipped and listed. Merge only removes
   a duplicate once nothing uses it any more.

## Solution

### Layout

```
Media                                                          [Add media ▾]
[ Library ]  [ Duplicates (4) ]  [ Landing images ]
┌ Folders ─────────┐ ┌ 🔍 Search name, alt text or tag  [Kind][Usage][Tag][Sort][▦|☰] ┐
│ All media    214 │ │ 214 files · 3 filters active (chips with ×)                     │
│ Unfiled       40 │ │ ┌──┐┌──┐┌──┐┌──┐┌──┐                                           │
│ Campaign-24   12 │ │ │☐ ││  ││  ││  ││  │  cards: thumb, kind icon, uses badge,     │
│ Products      88 │ │ └──┘└──┘└──┘└──┘└──┘  name, "2400×1600 · 312 KB"                │
│ + New folder     │ │                                                                 │
└──────────────────┘ └─────────────────────────────────────────────────────────────────┘
          ╭ 12 selected  Clear │ Move to ▾  Tag ▾  Copy URLs  Download  Export  Delete ╮
```

- Phone (390px): the folder rail becomes a select at the top of the toolbar; filters fold
  into a "Filters" sheet; cards are two across; the selection bar is fixed to the bottom
  above the safe area.
- The tab sits in the URL (`?tab=library|duplicates|landing`), so a link opens the right one.
- The detail panel (right sheet) keeps its job and gains file facts (dimensions, size, type,
  added by), links on every "Used in" row, Download, and a guard on unsaved edits.

### Decisions

- **Landing images move to their own tab.** They're a different job (assign a slot) and took
  the whole first screen. Behaviour doesn't change; the slot picker gains search.
- **Fingerprints.** `content_sha256` is the SHA-256 of the original file's bytes, hashed in
  the browser before any resize (or Drive's `sha256Checksum` for Drive imports), so an upload
  and a Drive import of the same file match. It's unknown (null) for assets made before this.
  `dhash` is a 64-bit difference hash of the decoded, orientation-corrected pixels, computed
  on the server for every image, old ones included (a resumable scan; it also fills a null
  `content_sha256` with the hash of the stored file, since identical bytes are always the
  same file). **Same file** = equal `content_sha256`, nothing else. **Looks alike** = `dhash`
  distance 0–5. Perceptual hashes ignore colour, so two cover overlays with the same outline
  in different colours can hash identically: Looks alike is a suggestion only, and nothing
  merges without a person (review of slice 02 changed this from "distance 0 counts as same").
- **Upload stops on a known file.** The upload route returns 409 with the existing asset when
  `content_sha256` matches, unless the request says `allow_duplicate`. The hash is checked
  before the image is optimised or stored, so a refused upload leaves no orphan file.
  Every uploader outside the library's own queue (the shared image picker, the campaign
  image field) takes the 409 as "use the existing file"; only the library queue asks.
- **Merge** keeps one asset and, for each other: points every use at the kept one (the
  replace-everywhere path, extended to `items.primary_media_asset_id` and
  `item_overlay_mappings.media_asset_id`, which today set-null or cascade on delete), adds its
  tags to the kept one, fills the kept one's alt text and folder if they're empty, then
  deletes it only if nothing uses it any more. A duplicate an **Email campaign** uses is kept
  and reported, because a sent email points at its rendition for good.
- **Suggested keeper**: most pixels, then most uses, then oldest.
- **Delete stays permanent, and always confirms.** A trash with restore is the upgrade path
  (`ponytail:` in the delete code). Confirm dialogs name the count and that it can't be
  undone, with buttons labelled by outcome.
- **Bulk delete splits.** One request; unused assets are deleted, in-use ones are returned
  with their uses and skipped. No "delete anyway" in bulk; that stays a one-file decision.
- **Zip in the browser.** Images are already WebP, so the zip stores without compressing
  (`fflate`, already in the lockfile). The browser fetches each hosted URL (public storage
  URLs answer CORS). Video and PDF are Drive links: they go in the CSV, not the zip. Cap: 300
  files per zip; more asks for a smaller selection (`ponytail:` naming streaming zip as the
  upgrade).
- **CSV** cells that start with `=`, `+`, `-` or `@` are prefixed with `'` so a spreadsheet
  doesn't run them as formulas.
- **Everything is filtered in the browser.** The library loads all asset rows once (cap
  5,000, today's limit); the grid renders lazily-loaded thumbnails without virtualisation
  (`ponytail:` ceiling about 2,000 files; upgrade is a virtualised grid). "Select all N
  matching" is then exact.
- **No new permission.** Everything stays behind `media`.
- **Admin copy is English**, like the rest of the Admin Panel.

### Out of scope

- Trash and restore; version history; replacing a file's bytes while keeping its URL.
- Saved views, drag-to-folder, nested folders.
- Hosting video or PDF files (they stay Drive links).
- Changing what counts as **Used**, or the **Email rendition** rules.

## Slices

See `issues/README.md`. Seven slices in two waves: three foundations (page shell, duplicate
fingerprints and merge API, bulk and export APIs), then four page features built on them
(select many, detail panel and safe actions, import many, duplicates tab).

## Testing

- Pure logic as vitest: library filter/sort/search, dHash and grouping, merge planning, CSV
  escaping, zip contents, bulk delete split, selection ranges.
- API routes tested through their lib functions against the existing supabase test doubles.
- Every slice that changes the page leaves desktop (light and dark) and phone screenshots on
  sample data (`.claude/skills/preview/fixtures/media*.mjs`).

## Research notes

Patterns adopted, with where they come from:

- Grid and list toggle, list carrying size and dimensions; sort by size (WordPress, Strapi).
- Checkbox on hover, Shift-click range, floating bar with count and Clear (Google Photos,
  Sanity media plugin, Adobe Spectrum ActionBar); "Select all N matching" stated explicitly
  (Gmail; Strapi's select-loaded-only is the trap).
- Bulk delete that skips in-use files and lists them, rather than failing the batch
  (Sanity media plugin fails the batch; Webflow brings in-use files back).
- Hash the original bytes before upload and offer the existing asset (Sanity Studio SHA-1,
  AEM duplicate detection); dHash distance 0 same, 1–10 possible variation, so ≤5 catches
  resizes and re-encodes, not crops (hackerfactor, Cloudinary pHash notes). Perceptual
  hashes ignore colour (imagehash).
- Duplicates view with groups and a suggested keeper; keeping one inherits the others' tags
  (Immich).
- Drop anywhere into the current folder; per-file queue with retry (Strapi, Payload, Uppy).
- Download, zip, copy URLs, metadata CSV with URLs (Shopify, Cloudinary, client-zip).
- Confirm only what can't be undone, name the consequence (NN/g).
- Selectable library: visible focus, and the cards are a plain list with a checkbox per
  card labelled with the file's name ("Select hero.webp"), and the selected count in a
  `role="status"` region (WCAG 4.1.3). The WAI-ARIA APG grid pattern (`role="grid"`,
  `aria-multiselectable`, `aria-selected`) was dropped: it promises arrow-key navigation
  and a roving tabindex, and without them screen readers switch to focus mode where the
  arrows do nothing. Upgrade path: build that navigation, then adopt the grid pattern.
