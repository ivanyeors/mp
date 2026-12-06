import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import { parseCsv } from "@/lib/csv";
import {
  DRIVE_LINK_SKIP_REASON,
  MAX_ZIP_FILES,
  assetsToCsv,
  buildZip,
  collectZipEntries,
  zipEntryNames,
  type ZipFetch,
} from "@/lib/media-assets/export";
import type { MediaAsset } from "@/lib/media-assets/types";

const BASE = "https://cdn.example/storage/v1/object/public/media";
let serial = 0;

function asset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  serial++;
  return {
    id: `a${serial}`,
    kind: "image",
    name: `Photo ${serial}`,
    alt_text: null,
    hosted_url: `${BASE}/photo-${serial}.webp`,
    drive_file_id: null,
    drive_url: null,
    content_sha256: null,
    dhash: null,
    fingerprinted_at: null,
    mime_type: "image/webp",
    byte_size: 312000,
    width: 2400,
    height: 1600,
    folder_id: null,
    tags: [],
    imported_at: null,
    last_used_at: null,
    created_by: null,
    created_at: "2026-12-01T08:00:00.000Z",
    updated_at: "2026-12-01T08:00:00.000Z",
    ...overrides,
  };
}

const lookups = {
  usageCount: (id: string) => (id === "uses-3" ? 3 : 0),
  folderName: (folderId: string) => (folderId === "f1" ? "Campaign-24" : undefined),
};

const HEADER =
  "name,kind,url,drive_url,alt_text,folder,tags,width,height,bytes,uses,last_used_at,created_at";

describe("assetsToCsv", () => {
  it("starts with a UTF-8 BOM, then the header in order", () => {
    const csv = assetsToCsv([], lookups);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe(HEADER);
  });

  it("writes one row per asset with folder, tags, sizes and uses", () => {
    const image = asset({
      id: "uses-3",
      name: "Hero",
      alt_text: "Mpillow Premium on a bed",
      folder_id: "f1",
      tags: ["shoot", "2026"],
      drive_url: "https://drive.google.com/file/d/x/view",
      last_used_at: "2026-12-02T09:00:00.000Z",
    });
    const video = asset({
      kind: "video",
      name: "Demo",
      hosted_url: `${BASE}/demo-preview.webp`,
      drive_url: "https://drive.google.com/file/d/v/view",
      mime_type: "video/mp4",
      width: null,
      height: null,
      byte_size: null,
    });

    const rows = parseCsv(assetsToCsv([image, video], lookups));

    expect(rows[0]).toEqual(HEADER.split(","));
    expect(rows[1]).toEqual([
      "Hero",
      "image",
      image.hosted_url,
      "https://drive.google.com/file/d/x/view",
      "Mpillow Premium on a bed",
      "Campaign-24",
      "shoot|2026",
      "2400",
      "1600",
      "312000",
      "3",
      "2026-12-02T09:00:00.000Z",
      "2026-12-01T08:00:00.000Z",
    ]);
    expect(rows[2]).toEqual([
      "Demo",
      "video",
      "",
      "https://drive.google.com/file/d/v/view",
      "",
      "",
      "",
      "",
      "",
      "",
      "0",
      "",
      "2026-12-01T08:00:00.000Z",
    ]);
  });

  it("leaves the uses cell blank, not 0, when the count is unknown", () => {
    const rows = parseCsv(assetsToCsv([asset({ name: "Hero" })], { ...lookups, usageCount: () => null }));
    expect(rows[1][HEADER.split(",").indexOf("uses")]).toBe("");
  });

  it("round-trips a name with a comma, a quote and a newline", () => {
    const name = 'Sofa, "blue"\nsecond line';
    const altText = "line one\r\nline two";
    const csv = assetsToCsv([asset({ name, alt_text: altText })], lookups);

    expect(csv).toContain('"Sofa, ""blue""\nsecond line"');
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[1][0]).toBe(name);
    expect(rows[1][4]).toBe(altText);
  });

  it.each([
    ["=SUM(A1)", "'=SUM(A1)"],
    ["+1 555", "'+1 555"],
    ["-draft", "'-draft"],
    ["@here", "'@here"],
    ["\tTabbed", "'\tTabbed"],
    ["\rReturn", "'\rReturn"],
    ["Total = 3", "Total = 3"],
  ])("writes the name %j as %j", (name, written) => {
    const rows = parseCsv(assetsToCsv([asset({ name })], lookups));
    expect(rows[1][0]).toBe(written);
  });

  it("guards formula starts in every text column, not only the name", () => {
    const rows = parseCsv(
      assetsToCsv([asset({ alt_text: "=HYPERLINK(\"x\")", tags: ["@team"] })], lookups),
    );
    expect(rows[1][4]).toBe("'=HYPERLINK(\"x\")");
    expect(rows[1][6]).toBe("'@team");
  });
});

describe("zipEntryNames", () => {
  it("names a hosted image .webp whatever its original extension", () => {
    expect(zipEntryNames([asset({ name: "Photo.jpg" }), asset({ name: "Scan.PNG" })])).toEqual([
      "Photo.webp",
      "Scan.webp",
    ]);
  });

  it("numbers collisions case-insensitively", () => {
    expect(
      zipEntryNames([
        asset({ name: "Hero" }),
        asset({ name: "Hero" }),
        asset({ name: "hero.jpg" }),
        asset({ name: "Other" }),
      ]),
    ).toEqual(["Hero.webp", "Hero (2).webp", "hero (3).webp", "Other.webp"]);
  });

  it("removes slashes and backslashes", () => {
    expect(zipEntryNames([asset({ name: "a/b" }), asset({ name: "..\\..\\evil" })])).toEqual([
      "ab.webp",
      "....evil.webp",
    ]);
  });

  it("uses the MIME type's extension, and keeps a known one when the type is unknown", () => {
    expect(
      zipEntryNames([
        asset({ name: "Spec", mime_type: "application/pdf" }),
        asset({ name: "Legacy.png", mime_type: null }),
        asset({ name: "/", mime_type: "image/webp" }),
      ]),
    ).toEqual(["Spec.pdf", "Legacy.png", "file.webp"]);
  });
});

describe("buildZip", () => {
  it("unzips to the same names and bytes, stored without compression", () => {
    const entries = [
      { name: "Hero.webp", bytes: new Uint8Array(4096) },
      { name: "Hero (2).webp", bytes: Uint8Array.from({ length: 300 }, (_, i) => i % 251) },
      { name: "Café.webp", bytes: new Uint8Array([1, 2, 3]) },
    ];

    const zip = buildZip(entries);
    const unzipped = unzipSync(zip);

    expect(Object.keys(unzipped).sort()).toEqual(entries.map((e) => e.name).sort());
    for (const e of entries) expect(unzipped[e.name]).toEqual(e.bytes);
    const stored = entries.reduce((n, e) => n + e.bytes.length, 0);
    expect(zip.length).toBeGreaterThan(stored);
  });
});

function fakeFetch(opts: { delay?: (url: string) => number; fail?: Record<string, number | "throw"> } = {}) {
  const state = { inFlight: 0, maxInFlight: 0, urls: [] as string[] };
  const fetchFn: ZipFetch = async (url) => {
    state.urls.push(url);
    state.inFlight++;
    state.maxInFlight = Math.max(state.maxInFlight, state.inFlight);
    await new Promise((resolve) => setTimeout(resolve, opts.delay?.(url) ?? 2));
    state.inFlight--;
    const failure = opts.fail?.[url];
    if (failure === "throw") throw new TypeError("Failed to fetch");
    const bytes = new TextEncoder().encode(url);
    return {
      ok: failure === undefined,
      status: failure ?? 200,
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    };
  };
  return { fetchFn, state };
}

describe("collectZipEntries", () => {
  it("skips video, PDF and link assets with the reason, and fetches only images", async () => {
    const images = [asset({ name: "One" }), asset({ name: "Two" })];
    const video = asset({ kind: "video", hosted_url: `${BASE}/v-preview.webp`, mime_type: "video/mp4" });
    const pdf = asset({ kind: "pdf", hosted_url: `${BASE}/p-preview.webp`, mime_type: "application/pdf" });
    const link = asset({ kind: "link", hosted_url: null, mime_type: null });
    const { fetchFn, state } = fakeFetch();

    const result = await collectZipEntries([video, images[0], pdf, link, images[1]], fetchFn);

    expect(state.urls).toEqual(images.map((a) => a.hosted_url));
    expect(result.entries.map((e) => e.name)).toEqual(["One.webp", "Two.webp"]);
    expect(new TextDecoder().decode(result.entries[1].bytes)).toBe(images[1].hosted_url);
    expect(result.skipped).toEqual([
      { asset: video, reason: DRIVE_LINK_SKIP_REASON },
      { asset: pdf, reason: DRIVE_LINK_SKIP_REASON },
      { asset: link, reason: DRIVE_LINK_SKIP_REASON },
    ]);
    expect(DRIVE_LINK_SKIP_REASON).toBe("Drive link: in the CSV, not the zip");
  });

  it("fetches four at a time, reports progress, and keeps the input order", async () => {
    const images = Array.from({ length: 11 }, (_, i) => asset({ name: `Shot ${i}` }));
    const { fetchFn, state } = fakeFetch({ delay: (url) => (Number(/(\d+)\.webp$/.exec(url)?.[1]) * 7) % 5 });
    const progress: Array<[number, number]> = [];

    const result = await collectZipEntries(images, fetchFn, (done, total) => progress.push([done, total]));

    expect(state.maxInFlight).toBe(4);
    expect(state.urls).toHaveLength(11);
    expect(progress).toEqual(Array.from({ length: 11 }, (_, i) => [i + 1, 11]));
    expect(result.entries.map((e) => e.name)).toEqual(images.map((a) => `${a.name}.webp`));
    expect(result.skipped).toEqual([]);
  });

  it("skips a file that fails to download, and zips the rest", async () => {
    const [ok, missing, offline] = [asset(), asset(), asset()];
    const { fetchFn } = fakeFetch({
      fail: { [missing.hosted_url!]: 404, [offline.hosted_url!]: "throw" },
    });

    const result = await collectZipEntries([ok, missing, offline], fetchFn);

    expect(result.entries.map((e) => e.name)).toEqual([`${ok.name}.webp`]);
    expect(result.skipped).toEqual([
      { asset: missing, reason: "Download failed (404)" },
      { asset: offline, reason: "Download failed" },
    ]);
  });

  it(`refuses more than ${MAX_ZIP_FILES} assets, naming the cap, before fetching`, async () => {
    expect(MAX_ZIP_FILES).toBe(300);
    const { fetchFn, state } = fakeFetch({ delay: () => 0 });
    const many = Array.from({ length: 301 }, () => asset());

    await expect(collectZipEntries(many, fetchFn)).rejects.toThrow(
      "A zip holds at most 300 files. Select 300 or fewer.",
    );
    expect(state.urls).toEqual([]);

    const result = await collectZipEntries(many.slice(0, 300), fetchFn);
    expect(result.entries).toHaveLength(300);
  });
});

describe("export.ts stays browser-safe", () => {
  it("imports only fflate, the CSV writer and types", () => {
    const imports = (path: string) =>
      [...readFileSync(path, "utf8").matchAll(/^import\s[^"]*"([^"]+)";$/gm)].map((m) => m[1]);
    expect(imports("lib/media-assets/export.ts")).toEqual(["fflate", "@/lib/csv", "./types"]);
    expect(readFileSync("lib/media-assets/export.ts", "utf8")).toMatch(/^import type \{ MediaAsset \} from "\.\/types";$/m);
    expect(imports("lib/csv.ts")).toEqual([]);
  });
});
