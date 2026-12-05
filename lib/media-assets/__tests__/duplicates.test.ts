import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  findDuplicateGroups,
  suggestKeeper,
  type DuplicateCandidate,
} from "@/lib/media-assets/duplicates";
import { dhashDistance, dhashOf, sha256Hex } from "@/lib/media-assets/fingerprint";

const BASE = "0000000000000000";

function flip(hash: string, bits: number[]): string {
  const nibbles = hash.split("").map((c) => parseInt(c, 16));
  for (const bit of bits) nibbles[15 - Math.floor(bit / 4)] ^= 1 << bit % 4;
  return nibbles.map((v) => v.toString(16)).join("");
}

let n = 0;
function candidate(partial: Partial<DuplicateCandidate> = {}): DuplicateCandidate {
  n++;
  return {
    id: `asset-${String(n).padStart(3, "0")}`,
    kind: "image",
    content_sha256: null,
    dhash: null,
    width: 1200,
    height: 800,
    created_at: `2026-0${(n % 9) + 1}-01T00:00:00Z`,
    uses: 0,
    ...partial,
  };
}

const sha = (c: string) => c.repeat(64);

describe("findDuplicateGroups: Same file", () => {
  it("groups equal content hashes, whatever their pixels say", () => {
    const a = candidate({ content_sha256: sha("a"), dhash: BASE });
    const b = candidate({ content_sha256: sha("a"), dhash: "ffffffffffffffff", width: 600, height: 400 });
    const unrelated = candidate({ content_sha256: sha("b") });

    expect(findDuplicateGroups([a, unrelated, b])).toEqual([
      { kind: "same", assetIds: [a.id, b.id], suggestedKeeperId: a.id },
    ]);
  });

  it("is equal content fingerprints only: dHash distance 0 at the same size is Looks alike", () => {
    const a = candidate({ dhash: BASE, width: 1200, height: 800 });
    const b = candidate({ dhash: BASE, width: 1200, height: 800 });
    expect(findDuplicateGroups([a, b])).toEqual([
      { kind: "alike", assetIds: [a.id, b.id], suggestedKeeperId: a.id },
    ]);

    const differentFiles = candidate({ content_sha256: sha("1"), dhash: BASE });
    const samePixelsOtherFile = candidate({ content_sha256: sha("2"), dhash: BASE });
    expect(findDuplicateGroups([differentFiles, samePixelsOtherFile])[0].kind).toBe("alike");

    const resized = candidate({ dhash: BASE, width: 600, height: 400 });
    expect(findDuplicateGroups([a, resized])[0].kind).toBe("alike");
  });

  it("calls two pictures of one shape in different colours Looks alike, not Same file, though their dHash is equal", async () => {
    const shape = (fill: string) =>
      sharp(
        Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240"><rect width="360" height="240" fill="#ffffff"/><rect x="120" y="60" width="160" height="120" fill="${fill}" shape-rendering="crispEdges"/></svg>`,
        ),
      )
        .png()
        .toBuffer();
    const [navy, maroon] = await Promise.all([shape("#1f2a44"), shape("#5a1e2b")]);
    expect(dhashDistance(await dhashOf(navy), await dhashOf(maroon))).toBe(0);

    const a = candidate({ content_sha256: sha256Hex(navy), dhash: await dhashOf(navy), width: 360, height: 240 });
    const b = candidate({ content_sha256: sha256Hex(maroon), dhash: await dhashOf(maroon), width: 360, height: 240 });
    expect(a.content_sha256).not.toBe(b.content_sha256);
    expect(findDuplicateGroups([a, b])).toEqual([
      { kind: "alike", assetIds: [a.id, b.id], suggestedKeeperId: a.id },
    ]);
  });

  it("never groups assets of different kinds", () => {
    const image = candidate({ content_sha256: sha("c"), kind: "image" });
    const pdf = candidate({ content_sha256: sha("c"), kind: "pdf" });
    expect(findDuplicateGroups([image, pdf])).toEqual([]);
  });
});

describe("findDuplicateGroups: Looks alike", () => {
  it("is dHash distance up to 5 and not 6", () => {
    const a = candidate({ dhash: BASE });
    const five = candidate({ dhash: flip(BASE, [0, 9, 18, 27, 36]), width: 800, height: 533 });
    const six = candidate({ dhash: flip(BASE, [1, 10, 19, 28, 37, 46]), width: 800, height: 533 });

    expect(findDuplicateGroups([a, five])).toEqual([
      { kind: "alike", assetIds: [a.id, five.id], suggestedKeeperId: a.id },
    ]);
    expect(findDuplicateGroups([a, six])).toEqual([]);
  });

  it("only compares images", () => {
    const a = candidate({ kind: "video", dhash: BASE });
    const b = candidate({ kind: "video", dhash: flip(BASE, [3]) });
    expect(findDuplicateGroups([a, b])).toEqual([]);
  });
});

describe("findDuplicateGroups: one group per asset", () => {
  it("joins chains into one group, so an asset is never in two, and calls it alike unless every pair is the same file", () => {
    const a = candidate({ content_sha256: sha("d"), dhash: BASE });
    const b = candidate({ content_sha256: sha("d"), dhash: BASE });
    const c = candidate({ dhash: flip(BASE, [0, 1, 2]) });
    const d = candidate({ dhash: flip(BASE, [0, 1, 2, 3, 4, 5, 6]) });
    const loner = candidate({ dhash: "ffffffffffffffff" });

    const groups = findDuplicateGroups([a, b, c, d, loner]);

    expect(groups).toHaveLength(1);
    expect(groups[0].kind).toBe("alike");
    expect(groups[0].assetIds.sort()).toEqual([a.id, b.id, c.id, d.id].sort());
    const everyId = groups.flatMap((g) => g.assetIds);
    expect(new Set(everyId).size).toBe(everyId.length);
  });

  it("keeps separate groups apart", () => {
    const same1 = candidate({ content_sha256: sha("e") });
    const same2 = candidate({ content_sha256: sha("e") });
    const alike1 = candidate({ dhash: "ffffffffffffffff" });
    const alike2 = candidate({ dhash: flip("ffffffffffffffff", [2, 4]), width: 300, height: 200 });

    const groups = findDuplicateGroups([same1, alike1, same2, alike2]);
    expect(groups.map((g) => [g.kind, g.assetIds])).toEqual([
      ["same", [same1.id, same2.id]],
      ["alike", [alike1.id, alike2.id]],
    ]);
  });
});

describe("suggested keeper", () => {
  it("prefers most pixels, then most uses, then the oldest", () => {
    const small = candidate({ width: 800, height: 600, uses: 9, created_at: "2025-01-01T00:00:00Z" });
    const big = candidate({ width: 2400, height: 1600, uses: 0, created_at: "2026-09-01T00:00:00Z" });
    expect(suggestKeeper([small, big]).id).toBe(big.id);

    const used = candidate({ width: 1200, height: 800, uses: 3, created_at: "2026-09-01T00:00:00Z" });
    const unused = candidate({ width: 1200, height: 800, uses: 0, created_at: "2025-01-01T00:00:00Z" });
    expect(suggestKeeper([unused, used]).id).toBe(used.id);

    const newer = candidate({ width: 1200, height: 800, uses: 1, created_at: "2026-09-01T00:00:00Z" });
    const older = candidate({ width: 1200, height: 800, uses: 1, created_at: "2026-02-01T00:00:00Z" });
    expect(suggestKeeper([newer, older]).id).toBe(older.id);
  });

  it("is what findDuplicateGroups suggests", () => {
    const old = candidate({ content_sha256: sha("f"), width: 1200, height: 800, uses: 0, created_at: "2025-01-01T00:00:00Z" });
    const used = candidate({ content_sha256: sha("f"), width: 1200, height: 800, uses: 2, created_at: "2026-01-01T00:00:00Z" });
    expect(findDuplicateGroups([old, used])[0].suggestedKeeperId).toBe(used.id);
  });
});
