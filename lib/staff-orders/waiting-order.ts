import type { SupabaseClient } from "@supabase/supabase-js";

export type WaitingOrderLookup =
  | { kind: "waiting"; orderId: string }
  | { kind: "none"; submitted: boolean }
  | { kind: "error"; message: string };

export const WINNER_WAIT = { tries: 8, waitMs: 250 };

async function readOnce(admin: SupabaseClient, resultId: string) {
  return admin.from("mp_config_responses").select("status, order_id").eq("id", resultId).maybeSingle();
}

export async function findWaitingOrder(
  admin: SupabaseClient,
  resultId: string,
  opts: { waitForWinner: boolean },
): Promise<WaitingOrderLookup> {
  const tries = opts.waitForWinner ? WINNER_WAIT.tries : 1;
  let submitted = false;
  for (let attempt = 0; attempt < tries; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, WINNER_WAIT.waitMs));
    const { data, error } = await readOnce(admin, resultId);
    if (error) return { kind: "error", message: error.message };
    if (data?.status === "awaiting_payment" && data.order_id) return { kind: "waiting", orderId: String(data.order_id) };
    submitted = data?.status != null;
    if (data?.status !== "held" || data.order_id) break;
  }
  return { kind: "none", submitted };
}
