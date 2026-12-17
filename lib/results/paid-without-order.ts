export const UNSETTLED_STATUSES = ["assigned", "expired", "accepted"] as const;

export type UnsettledResult = {
  id: string;
  status: string | null;
  order_id: string | null;
  paired_build_id: string | null;
  payment_intent_id: string | null;
  topup_payment_intent_id: string | null;
  customer_email: string | null;
  final_amount: number | string | null;
  currency: string | null;
  last_moved_at: string | null;
};

export type IntentFacts = { status: string; amount_received: number; currency: string };

export type PaidWithoutOrder = {
  resultId: string;
  status: string;
  customerEmail: string | null;
  intentId: string;
  taken: number;
  currency: string;
  movedAt: string | null;
  orderCarryingPayment: string | null;
};

export function paymentIntentOf(row: Pick<UnsettledResult, "payment_intent_id" | "topup_payment_intent_id">): string | null {
  return row.payment_intent_id ?? row.topup_payment_intent_id;
}

export function paidWithoutOrder(
  rows: readonly UnsettledResult[],
  intents: ReadonlyMap<string, IntentFacts>,
  orderByPayment: ReadonlyMap<string, string>,
): PaidWithoutOrder[] {
  const listedIntents = new Set<string>();
  const found: PaidWithoutOrder[] = [];
  const anchorsFirst = [...rows].sort(
    (a, b) => Number(a.paired_build_id != null && a.paired_build_id !== a.id) - Number(b.paired_build_id != null && b.paired_build_id !== b.id),
  );
  for (const row of anchorsFirst) {
    if (row.order_id || !UNSETTLED_STATUSES.includes(row.status as (typeof UNSETTLED_STATUSES)[number])) continue;
    const intentId = paymentIntentOf(row);
    const intent = intentId ? intents.get(intentId) : undefined;
    if (!intentId || intent?.status !== "succeeded" || listedIntents.has(intentId)) continue;
    listedIntents.add(intentId);
    found.push({
      resultId: row.id,
      status: row.status as string,
      customerEmail: row.customer_email,
      intentId,
      taken: intent.amount_received / 100,
      currency: intent.currency.toUpperCase(),
      movedAt: row.last_moved_at,
      orderCarryingPayment: orderByPayment.get(intentId) ?? null,
    });
  }
  return found;
}
