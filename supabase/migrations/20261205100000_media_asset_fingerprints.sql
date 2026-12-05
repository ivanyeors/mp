-- Content fingerprints on Media Assets, to find copies of the same picture
-- (PRD-media-library-redesign slice 02). Additive only: three nullable
-- columns and one index. No existing row changes.
--
-- content_sha256: the SHA-256 of the original file's bytes, lower-case hex.
-- An upload hashes the file in the browser before any resize; a Drive import
-- takes Drive's sha256Checksum. Unknown (null) for Assets made before this,
-- and for Google Docs files, which Drive gives no checksum. Not unique: the
-- library already holds copies, and a Staff member can upload one on purpose.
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
