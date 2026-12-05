# Slice 02 — Content fingerprints, duplicate groups and merge (server)

Type: AFK
Parent: `.claude/PRD-media-library-redesign/media-library-redesign-prd.md` (HMW 5, 6)
Blocked by: none (no UI; slices 06 and 07 build the screens on it)

## What to build

### Schema

Migration `supabase/migrations/20261205100000_media_asset_fingerprints.sql`, additive only:

- `media_assets.content_sha256 text` — lower-case hex, check `~ '^[0-9a-f]{64}$'`; partial
  index where not null (not unique: the library already holds duplicates).
- `media_assets.dhash text` — 16 lower-case hex chars (64 bits), check `~ '^[0-9a-f]{16}$'`.
- `media_assets.fingerprinted_at timestamptz` — set when the scan has looked at an asset,
  whether or not it could compute a `dhash`, so an undecodable file isn't retried forever.

Read `graphify-out/DATA_LAYER.md` for every writer of `media_assets` first.

### Fingerprints (`lib/media-assets/fingerprint.ts`)

- `dhashOf(bytes)`: sharp → rotate (EXIF) → greyscale → resize 9×8 `fit: fill` → raw; bit =
  left pixel brighter than right, row by row → 16 hex chars. `dhashDistance(a, b)`: popcount
  of the XOR.
- `sha256Hex(bytes)`.
- Every image ingest (direct upload, Drive image import, re-import) stores `dhash` of the
  stored master and `fingerprinted_at`.
- `content_sha256` is the hash of the **original** file:
  - Direct upload: the form may carry `content_sha256` (hashed in the browser before any
    resize; slice 06 sends it). Validate the format; if absent, hash the received bytes.
  - Drive import (any kind): Drive's `sha256Checksum` (add it to the Drive file fields).
    Absent for Google Docs files: leave null.

### Refusing a known file

- `POST /api/media`: if `content_sha256` matches an existing asset and the form doesn't carry
  `allow_duplicate=1`, answer **409** `{ error, duplicate: MediaAsset }` **before** optimising
  or writing storage.
- Drive import: if another asset has the same `content_sha256`, answer as today's
  `existing: true` with that asset; if it has no `drive_file_id`, record this Drive file on it
  (provenance) so the next import of the same Drive file short-circuits.
- If the row insert fails after the storage upload, remove the uploaded object (today a
  unique violation leaves an orphan file and a raw 500).

### Scanning existing images

`POST /api/media-assets/fingerprint` (permission `media`): fingerprints up to 25 image assets
with a `hosted_url` and no `fingerprinted_at`, fetching each hosted file; returns
`{ scanned, remaining }`. A fetch or decode failure sets `fingerprinted_at` with a null
`dhash`. Safe to call repeatedly and concurrently (an asset done twice is harmless).

### Duplicate groups (`lib/media-assets/duplicates.ts`)

`findDuplicateGroups(assets)`:

- Two assets are **same file** if their `content_sha256` are equal, and only then. They
  **look alike** if both are images and their `dhash` distance is 0–5 (any dimensions).
  (Changed in review: greyscale dHash can't tell two colours of the same overlay apart.)
- Union-find over both relations; every component of 2+ assets is one group, so an asset is
  in at most one group. A group is `same` if every pair in it is same file, else `alike`.
- `suggestedKeeperId`: most pixels, then most uses, then oldest `created_at`.
- Pairwise comparison is fine at this size (`ponytail:` O(n²), about 500k comparisons at
  1,000 images; upgrade is bucketing by hash prefix).

`GET /api/media-assets/duplicates` → `{ groups: [{ kind, assetIds, suggestedKeeperId }],
unscanned }` where `unscanned` counts images still without `fingerprinted_at`.

### Merge (`lib/media-assets/merge.ts`)

`POST /api/media-assets/merge { keeperId, duplicateIds }` (permission `media`). 400 if the
keeper is among the duplicates, an id doesn't exist, the kinds differ, or more than 50 ids.
For each duplicate, in order, stopping that duplicate (not the batch) on an error:

1. Point every use at the keeper: run replace-everywhere (`lib/media/replace.ts`) with the
   duplicate's and keeper's URL and id, id-only when either has no `hosted_url`. **Extend
   replace-everywhere** to `items.primary_media_asset_id` and
   `item_overlay_mappings.media_asset_id` (today they set-null or cascade when an asset is
   deleted, so a merge would silently drop product overlays). Check the unique constraints on
   `item_overlay_mappings` before writing.
2. Add the duplicate's tags to the keeper; copy its alt text and folder to the keeper only
   where the keeper's are empty.
3. List its uses again (`listAssetUsages`). None → delete it (the guarded delete, not
   forced). Any left (an **Email campaign**, `slide_media`) → keep it and report them.

Returns `{ results: [{ id, outcome: "merged" | "kept" | "failed", usages?, error? }] }`.
Merge is not one transaction (replace-everywhere isn't); the order above means a failure
leaves uses pointing at one of two copies of the same picture, never at nothing.

### Glossary and sample data

- `CONTEXT.md`, beside **Media Asset**: **Content fingerprint**, **Duplicate group** (Same
  file, Looks alike), **Merge** (media) with _Avoid_ lines separating it from **Publish**,
  **Promote** and replace-everywhere.
- `.claude/skills/preview/fixtures/media-duplicates.mjs`: made-up `media_assets` rows (ids
  starting `d0000000-`) forming one same-file pair by `content_sha256`, one same-pixels pair,
  and one looks-alike trio, some used by a sample `product_images` row.

## Acceptance criteria

- [ ] `dhashOf`: an image, its half-size resize and its re-encode at quality 50 are within
      distance 5 of each other; a different image is more than 10 away (vitest, images made
      with sharp in the test).
- [ ] Upload of a file whose `content_sha256` exists answers 409 with that asset and writes
      nothing to storage (the test asserts the storage upload was not called); with
      `allow_duplicate=1` it uploads.
- [ ] Drive import of a file whose `sha256Checksum` matches an uploaded asset returns that
      asset as existing and records the Drive provenance on it.
- [ ] A failed insert after upload removes the uploaded object.
- [ ] The fingerprint scan does at most 25 per call, reports `remaining`, and marks an
      undecodable file so a second call doesn't pick it again.
- [ ] `findDuplicateGroups`: same-file by hash; same-file by pixels needs equal dimensions;
      looks-alike at distance 5 but not 6; an asset in one group only; keeper order (pixels,
      uses, age).
- [ ] Merge: uses on blog, landing slot, product image, `items.primary_media_asset_id` and
      `item_overlay_mappings` all point at the keeper afterwards; tags unioned; alt filled
      only when empty; a duplicate used by an Email campaign is `kept` with its usages; kinds
      that differ → 400.
- [ ] The migration is additive only (no drop, no update without where).
- [ ] `pnpm test lib/media-assets lib/media` passes.

## Checks

```bash
pnpm test lib/media-assets lib/media app/api
```

The migration is applied by the owner (this session has no database access); say so in the
reply.
