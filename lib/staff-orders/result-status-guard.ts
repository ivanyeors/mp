import type { SupabaseClient } from "@supabase/supabase-js";

import { isUnpaidOrderStatus } from "@/lib/ecommerce/sold-status";
import { isResultOrderBuildSnapshot } from "@/lib/results/order-build-snapshot";

export async function whyStatusChangeRefused(
  admin: SupabaseClient,
  orderId: string,
  from: string | null | undefined,
  to: string,
): Promise<string | null> {
  if (!from || from === to) return null;
  const { data: lines, error: linesErr } = await admin
    .from("order_items")
    .select("customization_snapshot")
    .eq("order_id", orderId);
  if (linesErr) throw new Error(linesErr.message);
  const resultIds = (lines ?? [])
    .map((l) => l.customization_snapshot)
    .filter(isResultOrderBuildSnapshot)
    .map((snap) => snap.result_id);
  if (resultIds.length === 0) return null;
  if (isUnpaidOrderStatus(from) && to !== "cancelled") {
    return "This order is paid by its Payment link or Mark as paid, not by changing its status. Cancel it to free the customisation.";
  }
  if (from !== "cancelled") return null;

  const [{ data: spent, error: spentErr }, { data: returned, error: returnedErr }] = await Promise.all([
    admin.from("orders").select("points_spent").eq("id", orderId).maybeSingle(),
    admin.from("points_ledger").select("id").eq("order_id", orderId).eq("kind", "spend_release").limit(1),
  ]);
  if (spentErr) throw new Error(spentErr.message);
  if (returnedErr) throw new Error(returnedErr.message);
  if (Number(spent?.points_spent ?? 0) > 0 && (returned?.length ?? 0) > 0) {
    return "The points used on this order went back to the customer when it was cancelled, so it can't be re-opened. Make a new order.";
  }

  const { data: results, error } = await admin
    .from("mp_config_responses")
    .select("id, order_id")
    .in("id", resultIds);
  if (error) throw new Error(error.message);
  const rows = (results ?? []) as Array<{ order_id: string | null }>;

  if (rows.length !== new Set(resultIds).size || rows.some((r) => r.order_id !== orderId)) {
    return "This order's customisation has moved on since it was cancelled, so the order can't be re-opened.";
  }
  return null;
}
