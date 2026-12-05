# Slice 03 — Bulk actions API and export building blocks

Type: AFK
Parent: `.claude/PRD-media-library-redesign/media-library-redesign-prd.md` (HMW 2, 4, 6)
Blocked by: none (no page changes; slice 04 puts these behind the selection bar)

## What to build

### Bulk API

`POST /api/media-assets/bulk` (permission `media`), logic in `lib/media-assets/bulk.ts`:

```ts
{ action: "move", ids, folderId: string | null }      // null = Unfiled
{ action: "add_tags" | "remove_tags", ids, tags: string[] }
{ action: "delete", ids }
```

- Validate at the boundary: 1–500 ids, each a uuid, no repeats; tags through the existing
  tag normaliser; `folderId` must exist when given. 400 with a reason otherwise.
- `move`: one update over the ids.
- `add_tags` / `remove_tags`: keep each asset's other tags; normalised, de-duplicated.
  Per-row updates are fine at this size (`ponytail:` naming the ceiling and a SQL function as
  the upgrade).
- `delete`: **one** usage scan for the whole batch (the inverted index in
  `lib/media/image-usages.ts`, not a per-asset scan per id). Unused assets are deleted the way
  the guarded delete does it (row, then the master file; **Email renditions** stay). Used
  ones are skipped. Answer
  `{ deleted: string[], skipped: [{ id, name, usages, deletable }] }`. An asset an **Email
  campaign** uses is always skipped. There's no force flag in bulk.
- Returns the updated assets for `move` and the tag actions, so the page can update without
  a reload.

### Export building blocks (`lib/media-assets/export.ts`, browser-safe, no server imports)

- `assetsToCsv(assets, { usageCount(id), folderName(id) })` → CSV text with header
  `name,kind,url,drive_url,alt_text,folder,tags,width,height,bytes,uses,last_used_at,created_at`;
  tags joined with `|`. RFC 4180 quoting (comma, quote, newline). Any cell starting with `=`,
  `+`, `-`, `@`, tab or carriage return is prefixed with `'`. Starts with a UTF-8 BOM so
  Excel reads non-ASCII names.
- `zipEntryNames(assets)` → a file name per asset: its name with the right extension for its
  MIME type (`.webp` for a hosted image), with `/` and `\` removed, and " (2)", " (3)"
  added on collisions, case-insensitively.
- `buildZip(entries: { name, bytes }[])` → `Uint8Array`, stored without compression (images
  are already WebP), using `fflate` (`zipSync` with level 0). Add `fflate` to `package.json`
  at the version already in `pnpm-lock.yaml` (0.8.3).
- `collectZipEntries(assets, fetchFn, onProgress)` → fetches the hosted URL of each image
  asset four at a time; returns `{ entries, skipped: [{ asset, reason }] }`. Video, PDF and
  link assets are skipped with reason "Drive link: in the CSV, not the zip". Refuses more
  than 300 assets with an error naming the cap (`ponytail:` in-memory zip; upgrade is a
  streaming zip).
- `MAX_ZIP_FILES = 300` exported for the UI.

## Acceptance criteria

- [ ] Bulk `move` to a folder and to Unfiled; `add_tags` then `remove_tags` leave unrelated
      tags in place; invalid ids, 501 ids, an unknown folder and empty tags → 400 (vitest on
      the lib, plus one route test for the permission gate: 403 without `media`).
- [ ] Bulk `delete` of three unused and two used assets deletes three and skips two with
      their usages; a campaign-used asset is skipped; the usage index is built once (the test
      counts consumer-table reads).
- [ ] `assetsToCsv`: header order; a name with a comma, a quote and a newline round-trips
      through a CSV parse; `=SUM(A1)` comes out as `'=SUM(A1)`; BOM present.
- [ ] `zipEntryNames`: `Photo.jpg` (hosted webp) becomes `Photo.webp`; two `Hero` become
      `Hero.webp` and `Hero (2).webp`; `a/b` loses the slash.
- [ ] `buildZip` output unzips (fflate `unzipSync` in the test) to the same names and bytes.
- [ ] `collectZipEntries` skips video, PDF and link assets with the reason, fetches at most
      four at once (the test's fake fetch tracks concurrency), and refuses 301 assets.

## Checks

```bash
pnpm test lib/media-assets app/api
```
