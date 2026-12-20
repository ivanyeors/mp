import { rowDropReason, type DropRowFacts } from "@/lib/results/drop-reason";
import type { DropReasonKind } from "@/lib/results/drop-reason-kinds";
import { isCompanion } from "@/lib/results/paired-build";
import { hasEnded, productLabel } from "@/lib/results/queue-pairs";

export type PaidInStoreFacts = {
  id?: string;
  paired_build_id?: string | null;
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
  product_type?: string | null;
  suggested_size?: string | null;
  suggested_tier?: string | null;
  suggested_length?: string | null;
  assigned_size?: string | null;
  assigned_tier?: string | null;
  assigned_length?: string | null;
};

export const PAID_IN_STORE_REFUSAL = {
  hasOrder: "It already has an order. Open that order to see how it stands.",
  notDropped: "Only a Result on Dropped can be recorded as paid in store.",
  assisted: "Assisted results are paid by the customer from the finish page, so they can't be recorded as paid in store.",
  partner: "Partner-assisted results are paid by their card hold, so they can't be recorded as paid in store.",
  finishFirst: "Finish customisation first: press Finish customisation… on Results and save its build, then record the payment.",
  balancePaid: "Its balance was already paid online, so recording it would take the money twice. Settle it on its Result page.",
  balancePaidAndEnded:
    "Its balance was paid online, so recording it would take the money twice. It has ended, so refund that payment in Stripe or settle it by hand. For an in-store sale, make a new customisation for them on a Staff device and press Pay in-store.",
  cardHeld: "A card is still held: cancel the Result to release it first, then record the payment.",
  noBuild:
    "It has no build to price: no size and tier (Mpillow) or length (Mbolster) was ever chosen. Make a new customisation for them on a Staff device and press Pay in-store.",
  twoHolds: "Its two builds name different card holds, so it can't be recorded here. Settle it by hand.",
  noOrdersPermission: "Recording a payment needs the Orders permission.",
} as const;

export type PaidInStoreVerdict =
  | { ok: true; reason: DropReasonKind; holdToCheck: string | null }
  | { ok: false; why: string };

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

export function hasBuildToPrice(row: PaidInStoreFacts): boolean {
  if (row.product_type === "bolster") return Boolean(row.assigned_length ?? row.suggested_length);
  return Boolean((row.assigned_size ?? row.suggested_size) && (row.assigned_tier ?? row.suggested_tier));
}

const PAID_ON_THEIR_OWN_DEVICE = new Set(["staff_assisted"]);

export function paidInStoreVerdict(row: PaidInStoreFacts, now: Date = new Date()): PaidInStoreVerdict {
  const no = (why: string): PaidInStoreVerdict => ({ ok: false, why });
  if (row.order_id) return no(PAID_IN_STORE_REFUSAL.hasOrder);
  const reads = rowDropReason(dropFacts(row), now);
  if (!reads) return no(PAID_IN_STORE_REFUSAL.notDropped);
  if (PAID_ON_THEIR_OWN_DEVICE.has(row.source ?? "")) return no(PAID_IN_STORE_REFUSAL.assisted);
  if (row.attribution_source === "assist") return no(PAID_IN_STORE_REFUSAL.partner);
  if (reads.kind === "stopped") return no(PAID_IN_STORE_REFUSAL.finishFirst);
  if (row.topup_paid_at) {
    return no(hasEnded(row) ? PAID_IN_STORE_REFUSAL.balancePaidAndEnded : PAID_IN_STORE_REFUSAL.balancePaid);
  }
  if (row.payment_intent_id && !hasEnded(row)) return no(PAID_IN_STORE_REFUSAL.cardHeld);
  if (!hasBuildToPrice(row)) return no(PAID_IN_STORE_REFUSAL.noBuild);
  return { ok: true, reason: reads.kind, holdToCheck: row.payment_intent_id ?? null };
}

export function paidInStoreReason(row: PaidInStoreFacts, now: Date = new Date()): DropReasonKind | null {
  const verdict = paidInStoreVerdict(row, now);
  return verdict.ok ? verdict.reason : null;
}

export function notPaidInStoreReason(row: PaidInStoreFacts, now: Date = new Date()): string {
  const verdict = paidInStoreVerdict(row, now);
  return verdict.ok ? "" : verdict.why;
}

export const endedAloneRefusal = (ended: PaidInStoreFacts, anchor: PaidInStoreFacts) =>
  `This ${productLabel(ended)} has ended but its ${productLabel(anchor)} has not. Record the ${productLabel(anchor)}, which is recorded on its own.`;

export function paidInStoreRefusal(rows: readonly PaidInStoreFacts[], now: Date = new Date()): string | null {
  const [lead] = rows;
  if (!lead) return PAID_IN_STORE_REFUSAL.notDropped;
  if (rows.length === 1 && isCompanion({ id: lead.id ?? "", paired_build_id: lead.paired_build_id }) && hasEnded(lead)) {
    return endedAloneRefusal(lead, { product_type: "pillow", created_at: null });
  }
  for (const row of rows) {
    const verdict = paidInStoreVerdict(row, now);
    if (verdict.ok) continue;
    return row === lead ? verdict.why : `Both builds of a Paired build must qualify, and its ${productLabel(row)} doesn't. ${verdict.why}`;
  }
  const holds = new Set(rows.map((r) => r.payment_intent_id ?? null));
  return holds.size > 1 ? PAID_IN_STORE_REFUSAL.twoHolds : null;
}

export function offersPaidInStore(rows: readonly PaidInStoreFacts[], now: Date = new Date()): boolean {
  return paidInStoreRefusal(rows, now) === null;
}
