import { rowDropReason, type DropRowFacts } from "./drop-reason";

export type DroppedAssignRow = Omit<DropRowFacts, "order" | "data">;

export function assignKeepsDropped(row: DroppedAssignRow, now: Date = new Date()): boolean {
  return row.status === "held" && rowDropReason({ ...row, order: null }, now) != null;
}

export type DraftFinishRow = Partial<DroppedAssignRow> & { created_at: string | null; attribution_source?: string | null };

const FINISHED_BY_THEIR_OWN_DEVICE = new Set(["staff_assisted"]);

export function finishesDraft(draft: DraftFinishRow, now: Date = new Date()): boolean {
  const row: DroppedAssignRow = {
    status: draft.status ?? null,
    source: draft.source ?? null,
    payment_intent_id: draft.payment_intent_id ?? null,
    created_at: draft.created_at,
    order_id: draft.order_id ?? null,
    topup_paid_at: draft.topup_paid_at ?? null,
    authorized_amount: draft.authorized_amount ?? null,
    assigned_at: draft.assigned_at ?? null,
  };
  return (
    row.status == null &&
    !row.order_id &&
    !row.payment_intent_id &&
    !FINISHED_BY_THEIR_OWN_DEVICE.has(row.source ?? "") &&
    draft.attribution_source !== "assist" &&
    rowDropReason({ ...row, order: null }, now)?.kind === "stopped" &&
    assignKeepsDropped({ ...row, status: "held" }, now)
  );
}

export const DRAFT_NOT_FINISHABLE =
  "This customisation can't be finished by Staff: an Assist link or Partner-assisted one is finished by its customer, and one with a card hold or an Order is followed up there.";

export type SavedAssignmentRow = {
  product_type: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  final_amount: number | string | null;
};

export function hasAssignedBuild(row: Omit<SavedAssignmentRow, "final_amount">): boolean {
  if (row.product_type === "bolster") return Boolean(row.assigned_length);
  return Boolean(row.assigned_size && row.assigned_tier);
}

export function hasSavedAssignment(row: SavedAssignmentRow): boolean {
  return row.final_amount != null && hasAssignedBuild(row);
}

export type StoredBuild = { size: string | null; tier: string | null; length: string | null };

type BuildColumn = "assigned_size" | "assigned_tier" | "assigned_length" | "suggested_size" | "suggested_tier" | "suggested_length";

export function buildOfStoredMix(
  row: Pick<SavedAssignmentRow, "product_type"> & { [K in BuildColumn]?: string | null },
): StoredBuild {
  const assigned = hasAssignedBuild({
    product_type: row.product_type,
    assigned_size: row.assigned_size ?? null,
    assigned_tier: row.assigned_tier ?? null,
    assigned_length: row.assigned_length ?? null,
  });
  return assigned
    ? { size: row.assigned_size ?? null, tier: row.assigned_tier ?? null, length: row.assigned_length ?? null }
    : { size: row.suggested_size ?? null, tier: row.suggested_tier ?? null, length: row.suggested_length ?? null };
}

export function awaitsPaymentRequest(row: DroppedAssignRow & SavedAssignmentRow, now: Date = new Date()): boolean {
  return assignKeepsDropped(row, now) && hasSavedAssignment(row) && !row.topup_paid_at;
}

const UNSENT_BUILD = ["assigned_size", "assigned_tier", "assigned_length", "final_amount"] as const;

export function asTheCustomerSees<T extends { status: string | null }>(row: T): T {
  // ponytail: hides a saved build only while the Result is held. One that ends (expired, cancelled) without Request payment sending it shows that build, and Reorder copies it, since nothing marks a build as sent: assigned_at was backfilled (20260916054222) only for Results then assigned, so older ended Results that were sent look the same. Upgrade: record when a build is sent, backfilled from accepted, captured and declined Results, and hide any build not sent.
  if (row.status !== "held") return row;
  const shown: Record<string, unknown> = { ...row };
  for (const key of UNSENT_BUILD) if (key in shown) shown[key] = null;
  return shown as T;
}

export function draftToFinish<R extends DraftFinishRow & { id: string }>(members: readonly R[], now: Date = new Date()): string | null {
  return members.find((m) => finishesDraft(m, now))?.id ?? null;
}
