import { endingPlan, isAnchor, isCompanion, pickPartner, type PairedRow } from "./paired-build";
import { resultSourceKey } from "./draft-progress";
import { isMbolsterResult } from "./product-kind";
import {
  bucketFor,
  STAGE_BUCKETS,
  type BucketOrder,
  type ResultStage,
  type StageBucket,
  type StuckReason,
} from "./result-stage";
import type { CsvRow } from "./rows-to-csv";

export type QueueRow = PairedRow & {
  status?: string | null;
  product_type?: string | null;
  payment_intent_id?: string | null;
  order_id?: string | null;
  assigned_at?: string | null;
  order?: BucketOrder | null;
};

export type QueueMember<R extends QueueRow> = { row: R; stage: ResultStage; stuckReason?: StuckReason | null };

export function memberBucket<R extends QueueRow>(m: QueueMember<R>): StageBucket {
  const { row } = m;
  return bucketFor({
    stage: m.stage,
    stuckReason: m.stuckReason ?? null,
    status: row.status ?? null,
    order_id: row.order_id ?? null,
    payment_intent_id: row.payment_intent_id ?? null,
    assigned_at: row.assigned_at ?? null,
    order: row.order ?? null,
  });
}

export type QueueEntry<R extends QueueRow, M extends QueueMember<R> = QueueMember<R>> = {
  lead: M;
  companion: M | null;
};

const ENDED = new Set(["declined", "expired", "cancelled"]);

export const hasEnded = (row: { status?: string | null }) => ENDED.has(row.status ?? "");

export function productLabel(row: {
  product_type?: string | null;
  source?: string | null;
}): "Mpillow" | "Mbolster" {
  return isMbolsterResult(row) ? "Mbolster" : "Mpillow";
}

export function buildSpec(row: {
  product_type?: string | null;
  assigned_size?: string | null;
  suggested_size?: string | null;
  assigned_tier?: string | null;
  suggested_tier?: string | null;
  assigned_length?: string | null;
  suggested_length?: string | null;
}): string | null {
  if (row.product_type === "bolster") {
    const length = row.assigned_length ?? row.suggested_length;
    return length ? `${length} length` : null;
  }
  const size = row.assigned_size ?? row.suggested_size;
  return size ? `${size} · ${(row.assigned_tier ?? row.suggested_tier) ?? "—"} tier` : null;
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
  return new Set(entryMembers(entry).map(memberBucket));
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

export type FilterRow = QueueRow & {
  data?: { name?: unknown } | null;
  source?: string | null;
  customer_email?: string | null;
  order_id?: string | null;
  order_number?: string | null;
};

export type OrderFilter = "all" | "has_order" | "no_order" | "mismatch";

export type QueueFilter = { search: string; source: string; order: OrderFilter };

type FilterMember = { row: FilterRow; stuckReason: StuckReason | null };

const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));

function matchesSource(m: FilterMember, source: string): boolean {
  return source === "all" || resultSourceKey(m.row) === source;
}

function matchesOrder(m: FilterMember, order: OrderFilter): boolean {
  if (order === "all") return true;
  if (order === "has_order") return Boolean(m.row.order_id);
  if (order === "no_order") return !m.row.order_id;
  return m.stuckReason === "order_mismatch";
}

function matchesSearch(m: FilterMember, q: string): boolean {
  if (!q) return true;
  return [m.row.id, m.row.data?.name, m.row.customer_email, m.row.order_number].some((v) =>
    text(v).toLowerCase().includes(q),
  );
}

export function entryMatches<R extends FilterRow, M extends QueueMember<R> & FilterMember>(
  entry: QueueEntry<R, M>,
  filter: QueueFilter,
): boolean {
  const q = filter.search.trim().toLowerCase();
  const members = entryMembers(entry);
  return (
    members.some((m) => matchesSource(m, filter.source)) &&
    members.some((m) => matchesOrder(m, filter.order)) &&
    members.some((m) => matchesSearch(m, q))
  );
}

export type DeleteEffect = { deleteId: string; cancelsId: string | null; releasesHold: boolean };

export function deleteEffect<R extends QueueRow>(entry: QueueEntry<R>): DeleteEffect {
  const lead = entry.lead.row;
  if (!entry.companion) return { deleteId: lead.id, cancelsId: null, releasesHold: false };
  const plan = endingPlan(lead, {
    id: entry.companion.row.id,
    paired_build_id: entry.companion.row.paired_build_id,
    status: entry.companion.row.status,
  });
  return { deleteId: lead.id, cancelsId: plan.cascadeTo, releasesHold: plan.releaseHold };
}

export function rowsAfterDelete<R extends QueueRow>(rows: ReadonlyArray<R>, effect: DeleteEffect): R[] {
  return rows
    .filter((r) => r.id !== effect.deleteId)
    .map((r) => {
      if (r.id === effect.cancelsId) return { ...r, status: "cancelled", paired_build_id: null };
      if (r.paired_build_id === effect.deleteId) return { ...r, paired_build_id: null };
      return r;
    });
}

export type CsvSourceRow = FilterRow & {
  updated_at?: string | null;
  location_id?: string | null;
  order?: { status?: string | null } | null;
  suggested_size?: string | null;
  suggested_tier?: string | null;
  suggested_length?: string | null;
  assigned_size?: string | null;
  assigned_tier?: string | null;
  assigned_length?: string | null;
};

export function queueCsvRows<R extends CsvSourceRow>(
  entries: ReadonlyArray<QueueEntry<R>>,
): CsvRow[] {
  return entries.flatMap(entryMembers).map(({ row, stage }) => ({
    id: row.id,
    updated_at: row.updated_at,
    name: text(row.data?.name) || null,
    product: productLabel(row),
    customer_email: row.customer_email,
    status: row.status,
    source: row.source,
    location_id: row.location_id,
    stage,
    order_number: row.order_number,
    order_status: row.order?.status ?? null,
    suggested_size: row.suggested_size,
    suggested_tier: row.suggested_tier,
    assigned_size: row.assigned_size,
    assigned_tier: row.assigned_tier,
    length: row.assigned_length ?? row.suggested_length ?? null,
  }));
}

export function pairDeleteWarning(effects: ReadonlyArray<DeleteEffect>): string | null {
  const cascading = effects.filter((e) => e.cancelsId);
  if (cascading.length === 0) return null;
  const holds = cascading.some((e) => e.releasesHold);
  if (effects.length === 1) {
    return `This Mpillow was bought with an Mbolster. Deleting the Mpillow also cancels its Mbolster${
      holds ? " and releases the card hold on both" : ""
    }.`;
  }
  const n = cascading.length;
  return `${n} of these ${n === 1 ? "is an Mpillow" : "are Mpillows"} bought with an Mbolster. Deleting ${
    n === 1 ? "it also cancels its Mbolster" : "them also cancels their Mbolsters"
  }${holds ? " and releases the card hold" : ""}.`;
}
