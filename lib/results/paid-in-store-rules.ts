import { rowDropReason, type DropRowFacts } from "@/lib/results/drop-reason";
import type { DropReasonKind } from "@/lib/results/drop-reason-kinds";

export const PAID_IN_STORE_REASONS: ReadonlySet<DropReasonKind> = new Set<DropReasonKind>(["did_not_pay", "saved_not_bought"]);

export type PaidInStoreFacts = Omit<DropRowFacts, "order">;

export function paidInStoreReason(row: PaidInStoreFacts, now: Date = new Date()): DropReasonKind | null {
  if (row.order_id) return null;
  const kind = rowDropReason({ ...row, order: null }, now)?.kind ?? null;
  return kind && PAID_IN_STORE_REASONS.has(kind) ? kind : null;
}

export function notPaidInStoreReason(row: PaidInStoreFacts, now: Date = new Date()): string {
  const reads = rowDropReason({ ...row, order: null }, now)?.label;
  const only = "Only a Dropped Result that reads Did not pay or Saved, not bought can be recorded as paid in store.";
  return reads ? `${only} This one reads ${reads}.` : `${only} This one isn't Dropped.`;
}
