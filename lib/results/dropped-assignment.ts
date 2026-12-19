import { rowDropReason, type DropRowFacts } from "./drop-reason";

export type DroppedAssignRow = Omit<DropRowFacts, "order" | "data">;

export function assignKeepsDropped(row: DroppedAssignRow, now: Date = new Date()): boolean {
  return row.status === "held" && rowDropReason({ ...row, order: null }, now) != null;
}

export type SavedAssignmentRow = {
  product_type: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  final_amount: number | string | null;
};

export function hasSavedAssignment(row: SavedAssignmentRow): boolean {
  if (row.final_amount == null) return false;
  if (row.product_type === "bolster") return Boolean(row.assigned_length);
  return Boolean(row.assigned_size && row.assigned_tier);
}

export function awaitsPaymentRequest(row: DroppedAssignRow & SavedAssignmentRow, now: Date = new Date()): boolean {
  return assignKeepsDropped(row, now) && hasSavedAssignment(row) && !row.topup_paid_at;
}
