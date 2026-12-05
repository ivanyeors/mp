import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { dhashDistance, dhashOf, dhashOrNull, sha256Hex } from "@/lib/media-assets/fingerprint";
import { isDhash, parseContentSha256 } from "@/lib/media-assets/types";

const svg = (body: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">` +
      `<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1">` +
      `<stop offset="0" stop-color="#202020"/><stop offset="1" stop-color="#e8e8e8"/></linearGradient></defs>` +
      `${body}</svg>`,
  );

const PILLOW = svg(
  `<rect width="640" height="480" fill="url(#g)"/>` +
    `<ellipse cx="230" cy="250" rx="170" ry="95" fill="#f2efe6"/>` +
    `<rect x="420" y="70" width="150" height="320" rx="30" fill="#3a4f8a"/>` +
    `<circle cx="120" cy="90" r="45" fill="#c9a227"/>`,
);
const OTHER = svg(
  `<rect width="640" height="480" fill="#7a7a7a"/>` +
    `<circle cx="500" cy="120" r="90" fill="#0c0c0c"/>` +
    `<rect x="30" y="270" width="320" height="170" fill="#fafafa"/>` +
    `<rect x="290" y="30" width="45" height="420" fill="#b8202a"/>`,
);

async function photo(source: Buffer) {
  return sharp(source).jpeg({ quality: 92 }).toBuffer();
}

describe("dhashOf", () => {
  it("is 16 lower-case hex characters", async () => {
    const hash = await dhashOf(await photo(PILLOW));
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    expect(isDhash(hash)).toBe(true);
  });

  it("keeps a half-size resize and a quality-50 re-encode within 5, and puts a different picture more than 10 away", async () => {
    const original = await photo(PILLOW);
    const halfSize = await sharp(original).resize(320, 240).jpeg({ quality: 85 }).toBuffer();
    const reencoded = await sharp(original).jpeg({ quality: 50 }).toBuffer();
    const asWebp = await sharp(original).webp({ quality: 80 }).toBuffer();
    const different = await photo(OTHER);

    const [a, half, q50, webp, other] = await Promise.all(
      [original, halfSize, reencoded, asWebp, different].map(dhashOf),
    );

    expect(dhashDistance(a, half)).toBeLessThanOrEqual(5);
    expect(dhashDistance(a, q50)).toBeLessThanOrEqual(5);
    expect(dhashDistance(half, q50)).toBeLessThanOrEqual(5);
    expect(dhashDistance(a, webp)).toBeLessThanOrEqual(5);
    expect(dhashDistance(a, other)).toBeGreaterThan(10);
    expect(dhashDistance(q50, other)).toBeGreaterThan(10);
  });

  it("reads EXIF orientation, so a photo stored on its side hashes like the upright one", async () => {
    const upright = await photo(PILLOW);
    const sideways = await sharp(upright).rotate(-90).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect(dhashDistance(await dhashOf(upright), await dhashOf(sideways))).toBeLessThanOrEqual(5);
  });

  it("throws on bytes that aren't an image, and dhashOrNull answers null", async () => {
    await expect(dhashOf(Buffer.from("not an image"))).rejects.toThrow();
    expect(await dhashOrNull(Buffer.from("not an image"))).toBeNull();
  });
});

describe("dhashDistance", () => {
  it("counts the differing bits", () => {
    expect(dhashDistance("0000000000000000", "0000000000000000")).toBe(0);
    expect(dhashDistance("0000000000000000", "0000000000000001")).toBe(1);
    expect(dhashDistance("0000000000000000", "ffffffffffffffff")).toBe(64);
    expect(dhashDistance("f0f0f0f0f0f0f0f0", "f0f0f0f0f0f0f0ff")).toBe(4);
  });

  it("refuses anything that isn't a 16-character hex hash", () => {
    expect(() => dhashDistance("abc", "0000000000000000")).toThrow();
    expect(() => dhashDistance("000000000000000G", "0000000000000000")).toThrow();
  });
});

describe("content hashes", () => {
  it("sha256Hex is the lower-case hex SHA-256 of the bytes", () => {
    const bytes = Buffer.from("Mpillow Premium");
    expect(sha256Hex(bytes)).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(sha256Hex(bytes)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("parseContentSha256 accepts 64 hex characters, in either case, and nothing else", () => {
    const hex = "ab".repeat(32);
    expect(parseContentSha256(hex)).toBe(hex);
    expect(parseContentSha256(` ${hex.toUpperCase()} `)).toBe(hex);
    expect(parseContentSha256(hex.slice(1))).toBeNull();
    expect(parseContentSha256(`${hex.slice(1)}z`)).toBeNull();
    expect(parseContentSha256(42)).toBeNull();
    expect(parseContentSha256(null)).toBeNull();
  });
});
