import { listMediaAssets } from "@/lib/media-assets";
import { buildUsageIndex } from "@/lib/media/image-usages";
import { dhashDistance } from "./fingerprint";
import { isDhash, type MediaAsset } from "./types";

export const LOOKS_ALIKE_MAX_DISTANCE = 5;

export type DuplicateCandidate = Pick<
  MediaAsset,
  "id" | "kind" | "content_sha256" | "dhash" | "width" | "height" | "created_at"
> & { uses: number };

export type DuplicateGroupKind = "same" | "alike";

export type DuplicateGroup = {
  kind: DuplicateGroupKind;
  assetIds: string[];
  suggestedKeeperId: string;
};

function pixelDistance(a: DuplicateCandidate, b: DuplicateCandidate): number | null {
  return isDhash(a.dhash) && isDhash(b.dhash) ? dhashDistance(a.dhash, b.dhash) : null;
}

export function isSameFile(a: DuplicateCandidate, b: DuplicateCandidate): boolean {
  if (a.kind !== b.kind) return false;
  if (a.content_sha256 && a.content_sha256 === b.content_sha256) return true;
  return (
    pixelDistance(a, b) === 0 &&
    a.width != null &&
    a.height != null &&
    a.width === b.width &&
    a.height === b.height
  );
}

export function looksAlike(a: DuplicateCandidate, b: DuplicateCandidate): boolean {
  if (a.kind !== "image" || b.kind !== "image") return false;
  const distance = pixelDistance(a, b);
  return distance !== null && distance <= LOOKS_ALIKE_MAX_DISTANCE;
}

const pixels = (a: DuplicateCandidate) => (a.width ?? 0) * (a.height ?? 0);

export function suggestKeeper(members: DuplicateCandidate[]): DuplicateCandidate {
  return [...members].sort(
    (a, b) =>
      pixels(b) - pixels(a) ||
      b.uses - a.uses ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
  )[0];
}

export function findDuplicateGroups(assets: DuplicateCandidate[]): DuplicateGroup[] {
  const parent = assets.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));

  // ponytail: O(n²) pairwise, about 500k comparisons at 1,000 images; bucket by hash prefix past that
  for (let i = 0; i < assets.length; i++) {
    for (let j = i + 1; j < assets.length; j++) {
      if (root(i) === root(j)) continue;
      if (isSameFile(assets[i], assets[j]) || looksAlike(assets[i], assets[j])) {
        parent[root(j)] = root(i);
      }
    }
  }

  const components = new Map<number, DuplicateCandidate[]>();
  assets.forEach((asset, i) => {
    const members = components.get(root(i));
    if (members) members.push(asset);
    else components.set(root(i), [asset]);
  });

  return [...components.values()]
    .filter((members) => members.length > 1)
    .map((members) => ({
      kind: members.every((a, i) => members.slice(i + 1).every((b) => isSameFile(a, b)))
        ? "same"
        : "alike",
      assetIds: members.map((a) => a.id),
      suggestedKeeperId: suggestKeeper(members).id,
    }));
}

export async function loadDuplicateGroups(): Promise<{
  groups: DuplicateGroup[];
  unscanned: number;
}> {
  const assets = await listMediaAssets();
  const usage = await buildUsageIndex(assets.map((a) => ({ id: a.id, hosted_url: a.hosted_url })));
  const groups = findDuplicateGroups(
    assets.map((a) => ({ ...a, uses: usage.byAssetId[a.id]?.length ?? 0 })),
  );
  const unscanned = assets.filter(
    (a) => a.kind === "image" && a.hosted_url && !a.fingerprinted_at,
  ).length;
  return { groups, unscanned };
}
