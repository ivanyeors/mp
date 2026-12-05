import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "@/lib/media-assets/fingerprint";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { fakeMediaAdmin, PUBLIC_MEDIA } from "./fake-media-admin";

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn(async () => null) }));

const { scanFingerprints, FINGERPRINT_SCAN_BATCH } = await import("@/lib/media-assets/fingerprint-scan");

const WEBP = await sharp({ create: { width: 90, height: 60, channels: 3, background: "#3a4f8a" } })
  .composite([{ input: Buffer.from('<svg width="45" height="60"><rect width="45" height="60" fill="#f2efe6"/></svg>'), left: 0, top: 0 }])
  .webp()
  .toBuffer();

const BROKEN = `${PUBLIC_MEDIA}broken.webp`;
const UNREACHABLE = `${PUBLIC_MEDIA}gone.webp`;
const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString();

const KNOWN_ORIGINAL = "a".repeat(64);
const REIMPORTED = { content_sha256: "b".repeat(64), dhash: "fedcba9876543210", fingerprinted_at: day(40) };

let db: FakeDb;
let whileReading: (url: string) => void = () => {};
const fetchMaster = vi.fn(async (url: string) => {
  whileReading(url);
  if (url === BROKEN) return Buffer.from("these bytes are not a picture");
  if (url === UNREACHABLE) throw new Error("its address answered 404");
  return WEBP;
});

beforeEach(() => {
  fetchMaster.mockClear();
  whileReading = () => {};
  db = {
    media_assets: [
      { id: "broken", kind: "image", hosted_url: BROKEN, content_sha256: null, fingerprinted_at: null, created_at: day(0) },
      { id: "gone", kind: "image", hosted_url: UNREACHABLE, content_sha256: null, fingerprinted_at: null, created_at: day(1) },
      ...Array.from({ length: 28 }, (_, i) => ({
        id: `img-${i}`,
        kind: "image",
        hosted_url: `${PUBLIC_MEDIA}img-${i}.webp`,
        content_sha256: i === 1 ? KNOWN_ORIGINAL : null,
        fingerprinted_at: null,
        created_at: day(2 + i),
      })),
      { id: "done", kind: "image", hosted_url: `${PUBLIC_MEDIA}done.webp`, dhash: "0123456789abcdef", fingerprinted_at: day(0), created_at: day(0) },
      { id: "video", kind: "video", hosted_url: `${PUBLIC_MEDIA}preview.webp`, fingerprinted_at: null, created_at: day(0) },
      { id: "no-file", kind: "image", hosted_url: null, fingerprinted_at: null, created_at: day(0) },
    ],
  };
  h.client = fakeMediaAdmin(db).client;
});

const row = (id: string) => db.media_assets.find((a) => a.id === id)!;

describe("scanFingerprints", () => {
  it("does at most 25 per call, reports what remains, and never picks an undecodable or unreachable file twice", async () => {
    expect(FINGERPRINT_SCAN_BATCH).toBe(25);

    expect(await scanFingerprints({ fetchMaster })).toEqual({ scanned: 25, remaining: 5 });
    expect(fetchMaster).toHaveBeenCalledTimes(25);
    expect(row("broken")).toMatchObject({ dhash: null, fingerprinted_at: expect.any(String) });
    expect(row("gone")).toMatchObject({ dhash: null, fingerprinted_at: expect.any(String) });
    expect(row("img-0").dhash).toMatch(/^[0-9a-f]{16}$/);

    fetchMaster.mockClear();
    expect(await scanFingerprints({ fetchMaster })).toEqual({ scanned: 5, remaining: 0 });
    expect(fetchMaster.mock.calls.map(([url]) => url)).not.toContain(BROKEN);
    expect(fetchMaster.mock.calls.map(([url]) => url)).not.toContain(UNREACHABLE);

    expect(await scanFingerprints({ fetchMaster })).toEqual({ scanned: 0, remaining: 0 });
  });

  it("leaves videos, file-less rows and already fingerprinted images alone", async () => {
    await scanFingerprints({ fetchMaster });
    await scanFingerprints({ fetchMaster });

    expect(row("done")).toMatchObject({ dhash: "0123456789abcdef", fingerprinted_at: day(0) });
    expect(row("video").fingerprinted_at).toBeNull();
    expect(row("no-file").fingerprinted_at).toBeNull();
    expect(fetchMaster).not.toHaveBeenCalledWith(`${PUBLIC_MEDIA}done.webp`);
  });

  it("fills an empty content fingerprint from the stored file's bytes only when they are a picture, and never overwrites one already there", async () => {
    await scanFingerprints({ fetchMaster });

    expect(row("img-0").content_sha256).toBe(sha256Hex(WEBP));
    expect(row("broken")).toMatchObject({ content_sha256: null, dhash: null, fingerprinted_at: expect.any(String) });
    expect(row("gone").content_sha256).toBeNull();
    expect(row("img-1")).toMatchObject({ content_sha256: KNOWN_ORIGINAL, dhash: expect.stringMatching(/^[0-9a-f]{16}$/) });
  });

  it("keeps what a re-import wrote while the scan was still reading the old file", async () => {
    whileReading = (url) => {
      if (url.endsWith("/img-0.webp")) Object.assign(row("img-0"), REIMPORTED);
    };
    await scanFingerprints({ fetchMaster });

    expect(row("img-0")).toMatchObject(REIMPORTED);
    expect(row("img-2").content_sha256).toBe(sha256Hex(WEBP));
  });
});

describe("POST /api/media-assets/fingerprint", () => {
  it("answers { scanned, remaining }", async () => {
    const { POST } = await import("@/app/api/media-assets/fingerprint/route");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(WEBP), { status: 200 })));
    try {
      const res = await POST();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, scanned: 25, remaining: 5 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
