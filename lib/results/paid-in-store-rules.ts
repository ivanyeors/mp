import { rowDropReason, type DropRowFacts } from "@/lib/results/drop-reason";
import type { DropReasonKind } from "@/lib/results/drop-reason-kinds";

export const PAID_IN_STORE_REASONS: ReadonlySet<DropReasonKind> = new Set<DropReasonKind>([
  "did_not_pay",
  "saved_not_bought",
  "card_step",
  "hold_expired",
]);

export type PaidInStoreFacts = {
  status?: string | null;
  source?: string | null;
  attribution_source?: string | null;
  payment_intent_id?: string | null;
  created_at: string | null;
  order_id?: string | null;
  topup_paid_at?: string | null;
  authorized_amount?: number | null;
  assigned_at?: string | null;
  data?: unknown;
};

const dropFacts = (row: PaidInStoreFacts): DropRowFacts => ({
  status: row.status ?? null,
  source: row.source ?? null,
  payment_intent_id: row.payment_intent_id ?? null,
  created_at: row.created_at,
  order_id: row.order_id ?? null,
  topup_paid_at: row.topup_paid_at ?? null,
  authorized_amount: row.authorized_amount ?? null,
  assigned_at: row.assigned_at ?? null,
  order: null,
  data: row.data,
});

const cardStepRanOut = (row: PaidInStoreFacts) =>
  !row.payment_intent_id && row.authorized_amount != null && !row.topup_paid_at;

export function paidInStoreReason(row: PaidInStoreFacts, now: Date = new Date()): DropReasonKind | null {
  if (row.order_id) return null;
  const kind = rowDropReason(dropFacts(row), now)?.kind ?? null;
  if (kind === "hold_expired" && !cardStepRanOut(row)) return null;
  return kind && PAID_IN_STORE_REASONS.has(kind) ? kind : null;
}

const PAID_ON_THEIR_OWN_DEVICE = new Set(["staff_assisted"]);

export function offersPaidInStore(rows: readonly PaidInStoreFacts[], now: Date = new Date()): boolean {
  return (
    rows.length > 0 &&
    rows.every(
      (row) =>
        !PAID_ON_THEIR_OWN_DEVICE.has(row.source ?? "") &&
        row.attribution_source !== "assist" &&
        paidInStoreReason(row, now) !== null,
    )
  );
}

export function notPaidInStoreReason(row: PaidInStoreFacts, now: Date = new Date()): string {
  const reads = rowDropReason(dropFacts(row), now);
  const only =
    "Only a Dropped Result that reads Did not pay, Saved, not bought, Left at the card step, or Hold expired with no card hold, can be recorded as paid in store.";
  if (!reads) return `${only} This one isn't Dropped.`;
  if (reads.kind === "stopped") {
    return `${only} This one reads ${reads.label}: press Finish customisation… on Results and save its build first.`;
  }
  if (reads.kind !== "hold_expired") return `${only} This one reads ${reads.label}.`;
  const why = row.payment_intent_id ? "its card was held" : row.topup_paid_at ? "its balance was paid online" : "it never reached the card step";
  return `${only} This one reads ${reads.label}, but ${why}.`;
}
