-- Content fingerprints on Media Assets, to find copies of the same picture
-- (PRD-media-library-redesign slice 02). Additive only: three nullable
-- columns and one index. No existing row changes.
--
-- content_sha256: the SHA-256 of the original file when known, else of the
-- stored file, lower-case hex. An upload hashes the bytes it receives (or
-- takes the browser's hash of the original); a Drive import takes Drive's
-- sha256Checksum; the scan fills it from the stored file of an older image
-- where it is null, never overwriting one, and only when that file decodes
-- as a picture. Null for Google Docs files, which Drive gives no checksum,
-- for Assets the scan has not reached, and for an undecodable stored file.
-- Not unique: the library already holds copies, and Staff can upload one on
-- purpose.
--
-- dhash: a 64-bit difference hash of the stored image's orientation-corrected
-- pixels, 16 lower-case hex characters, computed on the server for every image
-- (lib/media-assets/fingerprint.ts). Null when it could not be computed.
--
-- fingerprinted_at: when the server last looked at the Asset's pixels, set
-- whether or not it could compute a dhash, so the scan of older images
-- (POST /api/media-assets/fingerprint) never picks an undecodable file twice.
--
-- Written by lib/media-assets/index.ts (createMediaAsset, patchMediaAssetHosted,
-- recordFingerprint) only. Idempotent.

alter table public.media_assets
  add column if not exists content_sha256 text
    constraint media_assets_content_sha256_check check (content_sha256 ~ '^[0-9a-f]{64}$');

alter table public.media_assets
  add column if not exists dhash text
    constraint media_assets_dhash_check check (dhash ~ '^[0-9a-f]{16}$');

alter table public.media_assets
  add column if not exists fingerprinted_at timestamptz;

create index if not exists idx_media_assets_content_sha256
  on public.media_assets (content_sha256)
  where content_sha256 is not null;
