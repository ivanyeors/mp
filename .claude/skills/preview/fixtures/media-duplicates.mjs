// Settings → Media, Duplicates: made-up Media Assets that form one group of
// each kind the duplicate finder tells apart (lib/media-assets/duplicates.ts).
// Every name, hash and size is invented; the pictures are this app's own
// public files, so the thumbnails draw. A query string keeps each hosted_url
// unique, as the media_assets index requires.
//
// - Same file (equal content fingerprints): d…01 and d…02 (one upload, then
//   the same file again). d…01 is on a product's gallery.
// - Looks alike at dHash distance 0: d…03 and d…04, the same picture saved
//   twice as different files, so their content fingerprints differ though
//   their dHash and size match.
// - Looks alike: d…05, d…06 and d…07, the same photo at three sizes (dHash
//   distance 2, 3 and 5 between them). d…06, the middle size, is on a
//   product's gallery, so the suggested keeper (d…05, most pixels) is not the
//   one in use.
// - d…08 has not been fingerprinted yet, so the scan has one image left.

const PRODUCT = "00000000-0000-4000-8000-00000000d002";

const id = (n) => `d0000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

export default function mediaDuplicates({ now }) {
  const origin = `http://localhost:${process.env.PREVIEW_PORT ?? 3100}`;
  const daysAgo = (d) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const hosted = (file, n) => `${origin}/${file}?sample=${n}`;

  const asset = (n, fields) => ({
    id: id(n),
    kind: "image",
    alt_text: null,
    drive_file_id: null,
    drive_url: null,
    mime_type: "image/webp",
    folder_id: null,
    tags: [],
    content_sha256: null,
    imported_at: null,
    last_used_at: null,
    created_by: null,
    ...fields,
    updated_at: fields.created_at,
  });

  const premiumSha = "5e1f0c2b9a8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f";

  const media_assets = [
    asset(1, {
      name: "Mpillow Premium on the bed.jpg",
      alt_text: "Mpillow Premium on a made bed",
      tags: ["premium", "bedroom"],
      hosted_url: hosted("m-pillow-518057-final-V-WEB.webp", 1),
      byte_size: 412_000,
      width: 2400,
      height: 1600,
      content_sha256: premiumSha,
      dhash: "e1c3870f1e3c78f0",
      fingerprinted_at: daysAgo(40),
      created_at: daysAgo(40),
      last_used_at: daysAgo(3),
    }),
    asset(2, {
      name: "Mpillow Premium on the bed (1).jpg",
      hosted_url: hosted("m-pillow-518057-final-V-WEB.webp", 2),
      byte_size: 412_000,
      width: 2400,
      height: 1600,
      content_sha256: premiumSha,
      dhash: "e1c3870f1e3c78f0",
      fingerprinted_at: daysAgo(5),
      created_at: daysAgo(5),
    }),
    asset(3, {
      name: "Mbolster studio shot.webp",
      alt_text: "Mbolster on a white background",
      tags: ["mbolster"],
      hosted_url: hosted("bolster_mbolster_size.webp", 3),
      byte_size: 268_000,
      width: 1600,
      height: 1600,
      content_sha256: "3c3c3c3c5a5a5a5a3c3c3c3c5a5a5a5a3c3c3c3c5a5a5a5a3c3c3c3c5a5a5a5a",
      dhash: "00ff00ff00ff00ff",
      fingerprinted_at: daysAgo(1),
      created_at: daysAgo(120),
    }),
    asset(4, {
      name: "mbolster-studio-copy.webp",
      hosted_url: hosted("bolster_mbolster_size.webp", 4),
      byte_size: 268_000,
      width: 1600,
      height: 1600,
      content_sha256: "c3c3c3c3a5a5a5a5c3c3c3c3a5a5a5a5c3c3c3c3a5a5a5a5c3c3c3c3a5a5a5a5",
      dhash: "00ff00ff00ff00ff",
      fingerprinted_at: daysAgo(1),
      created_at: daysAgo(90),
    }),
    asset(5, {
      name: "Basic pillow lifestyle.jpg",
      tags: ["basic"],
      hosted_url: hosted("basic-mpillow.webp", 5),
      byte_size: 388_000,
      width: 2400,
      height: 1600,
      content_sha256: "0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9",
      dhash: "a5a5a5a5a5a5a5a5",
      fingerprinted_at: daysAgo(30),
      created_at: daysAgo(30),
    }),
    asset(6, {
      name: "Basic pillow lifestyle (small).jpg",
      alt_text: "Mpillow Basic on a sofa",
      hosted_url: hosted("basic-mpillow.webp", 6),
      byte_size: 121_000,
      width: 1200,
      height: 800,
      content_sha256: "7d6c5b4a39281706f5e4d3c2b1a090807d6c5b4a39281706f5e4d3c2b1a09080",
      dhash: "a5a5a5a5a5a5a5a6",
      fingerprinted_at: daysAgo(1),
      created_at: daysAgo(60),
      last_used_at: daysAgo(10),
    }),
    asset(7, {
      name: "Basic pillow lifestyle - Instagram.jpg",
      hosted_url: hosted("basic-mpillow.webp", 7),
      byte_size: 96_000,
      width: 1080,
      height: 720,
      content_sha256: "f0e1d2c3b4a5968778695a4b3c2d1e0ff0e1d2c3b4a5968778695a4b3c2d1e0f",
      dhash: "a2a5a5a5a5a5a5a5",
      fingerprinted_at: daysAgo(12),
      created_at: daysAgo(12),
    }),
    asset(8, {
      name: "Showroom counter.jpg",
      hosted_url: hosted("DSC03705.webp", 8),
      byte_size: 305_000,
      width: 2400,
      height: 1600,
      dhash: null,
      fingerprinted_at: null,
      created_at: daysAgo(200),
    }),
  ];

  const byId = new Map(media_assets.map((a) => [a.id, a]));
  const gallery = (n, position, assetNumber) => ({
    id: `d0000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`,
    product_id: PRODUCT,
    variant_id: null,
    // The file's own path: next/image (the Products list's thumbnails) refuses
    // an absolute localhost address, and draws a local path as it is.
    url: new URL(byId.get(id(assetNumber)).hosted_url).pathname,
    media_asset_id: id(assetNumber),
    alt_text: byId.get(id(assetNumber)).alt_text,
    position,
    created_at: daysAgo(3),
  });

  return {
    tables: {
      media_assets,
      product_images: [gallery(1, 0, 1), gallery(2, 1, 6)],
    },
  };
}
