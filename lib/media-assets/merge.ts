import { z } from "zod";
import {
  deleteMediaAssetGuarded,
  getMediaAsset,
  MediaAssetInUseError,
  normalizeTags,
  updateMediaAsset,
  type MediaAsset,
  type UpdateMediaAssetInput,
} from "@/lib/media-assets";
import type { ImageUsageEntry } from "@/lib/media/image-usages";
import { isPublicPathTag } from "@/lib/media/migrate-public";
import { runReplaceEverywhere, type ReplaceInput } from "@/lib/media/replace";

export const MERGE_MAX_DUPLICATES = 50;

const mergeRequestSchema = z.object({
  keeperId: z.uuid(),
  duplicateIds: z.array(z.uuid()).min(1).max(MERGE_MAX_DUPLICATES),
});

export class MergeRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MergeRequestError";
  }
}

export type MergeOutcome = {
  id: string;
  outcome: "merged" | "kept" | "failed";
  usages?: ImageUsageEntry[];
  error?: string;
};

export function parseMergeRequest(body: unknown): { keeperId: string; duplicateIds: string[] } {
  const parsed = mergeRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw new MergeRequestError(
      `Send a keeperId and 1 to ${MERGE_MAX_DUPLICATES} duplicateIds, each a Media Asset id`,
    );
  }
  const duplicateIds = [...new Set(parsed.data.duplicateIds)];
  if (duplicateIds.includes(parsed.data.keeperId)) {
    throw new MergeRequestError("The file to keep can't also be one of the duplicates");
  }
  return { keeperId: parsed.data.keeperId, duplicateIds };
}

export function mergedMetadata(keeper: MediaAsset, duplicate: MediaAsset): UpdateMediaAssetInput | null {
  const patch: UpdateMediaAssetInput = {};
  const carried = duplicate.tags.filter((tag) => !isPublicPathTag(tag));
  const tags = normalizeTags([...keeper.tags, ...carried]) ?? keeper.tags;
  if (tags.some((tag) => !keeper.tags.includes(tag))) patch.tags = tags;
  if (!keeper.alt_text?.trim() && duplicate.alt_text?.trim()) patch.alt_text = duplicate.alt_text;
  if (!keeper.folder_id && duplicate.folder_id) patch.folder_id = duplicate.folder_id;
  return Object.keys(patch).length > 0 ? patch : null;
}

function pointUsesAt(keeper: MediaAsset, duplicate: MediaAsset): ReplaceInput {
  const byUrl = Boolean(duplicate.hosted_url && keeper.hosted_url);
  return {
    oldUrl: byUrl ? duplicate.hosted_url! : "",
    newUrl: byUrl ? keeper.hosted_url! : "",
    oldAssetId: duplicate.id,
    newAssetId: keeper.id,
  };
}

export async function mergeMediaAssets(body: unknown): Promise<{ results: MergeOutcome[] }> {
  const { keeperId, duplicateIds } = parseMergeRequest(body);
  const ids = [keeperId, ...duplicateIds];
  const found = await Promise.all(ids.map((id) => getMediaAsset(id)));
  const missing = ids.filter((_, i) => !found[i]);
  if (missing.length > 0) throw new MergeRequestError(`No Media Asset with id ${missing.join(", ")}`);
  const [keeperBefore, ...duplicates] = found as MediaAsset[];
  if (duplicates.some((d) => d.kind !== keeperBefore.kind)) {
    throw new MergeRequestError("Only files of the same kind can be merged");
  }

  let keeper = keeperBefore;
  const results: MergeOutcome[] = [];
  for (const duplicate of duplicates) {
    try {
      await runReplaceEverywhere(pointUsesAt(keeper, duplicate));
      const patch = mergedMetadata(keeper, duplicate);
      if (patch) keeper = await updateMediaAsset(keeper.id, patch);
      await deleteMediaAssetGuarded(duplicate.id);
      results.push({ id: duplicate.id, outcome: "merged" });
    } catch (err) {
      results.push(
        err instanceof MediaAssetInUseError
          ? { id: duplicate.id, outcome: "kept", usages: err.usages }
          : {
              id: duplicate.id,
              outcome: "failed",
              error: err instanceof Error ? err.message : "Merge failed",
            },
      );
    }
  }
  return { results };
}
