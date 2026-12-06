import { isAnchor, isCompanion, pickPartner, type PairedRow } from "./paired-build";
import { bucketFor, STAGE_BUCKETS, type ResultStage, type StageBucket } from "./result-stage";

export type QueueRow = PairedRow & { status?: string | null; product_type?: string | null };

export type QueueMember<R extends QueueRow> = { row: R; stage: ResultStage };

export type QueueEntry<R extends QueueRow, M extends QueueMember<R> = QueueMember<R>> = {
  lead: M;
  companion: M | null;
};

const ENDED = new Set(["declined", "expired", "cancelled"]);

const hasEnded = (row: QueueRow) => ENDED.has(row.status ?? "");

export function productLabel(row: { product_type?: string | null }): "Mpillow" | "Mbolster" {
  return row.product_type === "bolster" ? "Mbolster" : "Mpillow";
}

export function groupPairs<R extends QueueRow, M extends QueueMember<R>>(
  members: ReadonlyArray<M>,
): QueueEntry<R, M>[] {
  const companionsByAnchor = new Map<string, M[]>();
  for (const m of members) {
    if (!isCompanion(m.row)) continue;
    const list = companionsByAnchor.get(m.row.paired_build_id!) ?? [];
    list.push(m);
    companionsByAnchor.set(m.row.paired_build_id!, list);
  }

  const joined = new Map<string, M>();
  for (const m of members) {
    if (!isAnchor(m.row)) continue;
    const candidates = companionsByAnchor.get(m.row.id) ?? [];
    const partner = pickPartner(
      candidates.map((c) => ({ id: c.row.id, status: c.row.status })),
      m.row.id,
    );
    const companion = partner ? candidates.find((c) => c.row.id === partner.id)! : null;
    if (!companion) continue;
    if (hasEnded(companion.row) && !hasEnded(m.row)) continue;
    joined.set(m.row.id, companion);
  }

  const hidden = new Set([...joined.values()].map((c) => c.row.id));
  return members
    .filter((m) => !hidden.has(m.row.id))
    .map((m) => ({ lead: m, companion: joined.get(m.row.id) ?? null }));
}

export function entryMembers<R extends QueueRow, M extends QueueMember<R>>(
  entry: QueueEntry<R, M>,
): M[] {
  return entry.companion ? [entry.lead, entry.companion] : [entry.lead];
}

export function entryBuckets<R extends QueueRow>(entry: QueueEntry<R>): Set<StageBucket> {
  return new Set(entryMembers(entry).map((m) => bucketFor(m.stage)));
}

export function countBuckets<R extends QueueRow>(
  entries: ReadonlyArray<QueueEntry<R>>,
): Record<StageBucket, number> {
  const counts = Object.fromEntries(STAGE_BUCKETS.map((b) => [b, 0])) as Record<StageBucket, number>;
  for (const entry of entries) for (const bucket of entryBuckets(entry)) counts[bucket] += 1;
  return counts;
}

export function standsAloneAsCompanion<R extends QueueRow>(entry: QueueEntry<R>): boolean {
  return entry.companion === null && isCompanion(entry.lead.row);
}
