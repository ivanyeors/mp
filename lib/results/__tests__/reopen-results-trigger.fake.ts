import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Row = Record<string, unknown>;
type Read = { data: Row | null; error: unknown };
type OrdersQuery = { update: (patch: Row) => unknown; maybeSingle: () => Promise<Read> };

export function reopenResultsOfUnpaidOrder(db: FakeDb, orderId: unknown) {
  for (const r of db.mp_config_responses ?? []) {
    if (r.order_id === orderId && r.status === "awaiting_payment") Object.assign(r, { status: "held", order_id: null, final_amount: null });
  }
}

export function withReopenTrigger<Q extends OrdersQuery>(db: FakeDb, q: Q): Q {
  let cancelling = false;
  const update = q.update;
  const maybeSingle = q.maybeSingle;
  return Object.assign(q, {
    update: (patch: Row) => ((cancelling = patch.status === "cancelled"), update(patch)),
    maybeSingle: async () => {
      const res = await maybeSingle();
      if (cancelling && res.data && res.data.paid_at == null) reopenResultsOfUnpaidOrder(db, res.data.id);
      return res;
    },
  });
}
