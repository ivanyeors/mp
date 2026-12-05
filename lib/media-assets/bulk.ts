import { supabaseAdmin } from "@/lib/supabase/server";
import { IN_CHUNK, selectAllIn } from "@/lib/supabase/select-all";
import {
  buildUsageIndex,
  usageBlocksDeletion,
  type ImageUsageEntry,
} from "@/lib/media/image-usages";
import { storagePathFromHostedUrl } from "@/lib/media-assets/ingest";
import { BULK_MAX_IDS, normalizeTags, type MediaAsset } from "./types";

export { BULK_MAX_IDS };

const ROW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type BulkMediaRequest =
  | { action: "move"; ids: string[]; folderId: string | null }
  | { action: "add_tags" | "remove_tags"; ids: string[]; tags: string[] }
  | { action: "delete"; ids: string[] };

export type BulkSkippedAsset = {
  id: string;
  name: string;
  usages: ImageUsageEntry[];
  deletable: boolean;
};

export type BulkUpdateResult = { assets: MediaAsset[]; missing: string[] };

export type BulkDeleteResult = {
  deleted: string[];
  skipped: BulkSkippedAsset[];
  missing: string[];
  orphanedFiles: string[];
};

export type BulkMediaResult = BulkUpdateResult | BulkDeleteResult;

export class BulkRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BulkRequestError";
  }
}

function parseIds(ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > BULK_MAX_IDS) {
    throw new BulkRequestError(`ids must list 1 to ${BULK_MAX_IDS} assets`);
  }
  const seen = new Set<string>();
  ids.forEach((id, i) => {
    if (typeof id !== "string" || !ROW_ID.test(id)) {
      throw new BulkRequestError(`ids[${i}] is not an asset id`);
    }
    if (seen.has(id)) throw new BulkRequestError(`ids[${i}] repeats an earlier id`);
    seen.add(id);
  });
  return [...seen];
}

export function parseBulkMediaRequest(body: unknown): BulkMediaRequest {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new BulkRequestError("Send a JSON object");
  }
  const { action, ids, folderId, tags } = body as Record<string, unknown>;
  switch (action) {
    case "move": {
      const checkedIds = parseIds(ids);
      if (folderId === null) return { action, ids: checkedIds, folderId: null };
      if (typeof folderId === "string" && ROW_ID.test(folderId)) {
        return { action, ids: checkedIds, folderId };
      }
      throw new BulkRequestError("folderId must be a folder id, or null for Unfiled");
    }
    case "add_tags":
    case "remove_tags": {
      const checkedIds = parseIds(ids);
      const normalised = normalizeTags(tags);
      if (normalised === null) throw new BulkRequestError("tags must be a list of words");
      if (normalised.length === 0) throw new BulkRequestError("Give at least one tag");
      return { action, ids: checkedIds, tags: normalised };
    }
    case "delete":
      return { action, ids: parseIds(ids) };
    default:
      throw new BulkRequestError("action must be move, add_tags, remove_tags or delete");
  }
}

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += IN_CHUNK) out.push(items.slice(i, i + IN_CHUNK));
  return out;
}

function inIdOrder(ids: string[], assets: MediaAsset[]): BulkUpdateResult {
  const byId = new Map(assets.map((a) => [a.id, a]));
  return {
    assets: ids.flatMap((id) => byId.get(id) ?? []),
    missing: ids.filter((id) => !byId.has(id)),
  };
}

async function loadAssets(ids: string[]): Promise<BulkUpdateResult> {
  const db = supabaseAdmin();
  const rows = await selectAllIn(ids, (chunk) =>
    db.from("media_assets").select("*").in("id", chunk).order("id"),
  );
  return inIdOrder(ids, rows as MediaAsset[]);
}

async function updateAssets(ids: string[], patch: Partial<MediaAsset>): Promise<MediaAsset[]> {
  const db = supabaseAdmin();
  const updated: MediaAsset[] = [];
  for (const chunk of chunks(ids)) {
    const { data, error } = await db.from("media_assets").update(patch).in("id", chunk).select("*");
    if (error) throw new Error(error.message);
    updated.push(...((data ?? []) as MediaAsset[]));
  }
  return updated;
}

async function moveAssets(ids: string[], folderId: string | null): Promise<BulkUpdateResult> {
  if (folderId) {
    const { data, error } = await supabaseAdmin()
      .from("media_folders")
      .select("id")
      .eq("id", folderId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new BulkRequestError("That folder does not exist");
  }
  return inIdOrder(ids, await updateAssets(ids, { folder_id: folderId }));
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i]);
}

async function retagAssets(
  ids: string[],
  action: "add_tags" | "remove_tags",
  tags: string[],
): Promise<BulkUpdateResult> {
  const { assets } = await loadAssets(ids);
  const results: MediaAsset[] = [];
  const groups = new Map<string, { tags: string[]; ids: string[] }>();
  for (const asset of assets) {
    const current = normalizeTags(asset.tags) ?? [];
    const next =
      action === "add_tags"
        ? (normalizeTags([...current, ...tags]) ?? [])
        : current.filter((t) => !tags.includes(t));
    if (sameTags(next, asset.tags ?? [])) {
      results.push(asset);
      continue;
    }
    const key = JSON.stringify(next);
    const group = groups.get(key) ?? { tags: next, ids: [] };
    group.ids.push(asset.id);
    groups.set(key, group);
  }

  // ponytail: one update per distinct resulting tag set, so up to 500 round trips
  // when every asset's tags differ, and a tag edit racing this one can be lost.
  // Upgrade: a SQL function that adds or removes tags over the ids in one statement.
  for (const group of groups.values()) {
    results.push(...(await updateAssets(group.ids, { tags: group.tags })));
  }
  return inIdOrder(ids, results);
}

async function removeMasterFiles(assets: MediaAsset[]): Promise<string[]> {
  const paths = assets.flatMap((a) => {
    const path = a.hosted_url ? storagePathFromHostedUrl(a.hosted_url) : null;
    return path ? [path] : [];
  });
  if (paths.length === 0) return [];
  let failure: unknown;
  try {
    const { error } = await supabaseAdmin().storage.from("media").remove(paths);
    if (!error) return [];
    failure = error;
  } catch (err) {
    failure = err;
  }
  console.error(
    `[media bulk delete] rows deleted but master files not removed from media: ${paths.join(", ")}`,
    failure,
  );
  return paths;
}

async function deleteUnusedAssets(ids: string[]): Promise<BulkDeleteResult> {
  const { assets, missing } = await loadAssets(ids);
  const { byAssetId } = await buildUsageIndex(
    assets.map(({ id, hosted_url }) => ({ id, hosted_url })),
  );

  const unused: MediaAsset[] = [];
  const skipped: BulkSkippedAsset[] = [];
  for (const asset of assets) {
    const usages = byAssetId[asset.id] ?? [];
    if (usages.length === 0) {
      unused.push(asset);
      continue;
    }
    skipped.push({
      id: asset.id,
      name: asset.name,
      usages,
      deletable: !usages.some(usageBlocksDeletion),
    });
  }

  const db = supabaseAdmin();
  const deleted: string[] = [];
  const orphanedFiles: string[] = [];
  // ponytail: permanent, like the one-file delete: nothing can be restored.
  // Upgrade: a trash that keeps the row and master file until it is emptied.
  for (const chunk of chunks(unused)) {
    const chunkIds = chunk.map((a) => a.id);
    const { error } = await db.from("media_assets").delete().in("id", chunkIds);
    if (error) throw new Error(error.message);
    deleted.push(...chunkIds);
    orphanedFiles.push(...(await removeMasterFiles(chunk)));
  }

  return { deleted, skipped, missing, orphanedFiles };
}

export async function bulkMediaAssets(body: unknown): Promise<BulkMediaResult> {
  const request = parseBulkMediaRequest(body);
  switch (request.action) {
    case "move":
      return moveAssets(request.ids, request.folderId);
    case "add_tags":
    case "remove_tags":
      return retagAssets(request.ids, request.action, request.tags);
    case "delete":
      return deleteUnusedAssets(request.ids);
  }
}
