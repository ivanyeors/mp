import type { SupabaseClient } from "@supabase/supabase-js";
import { deductInventoryForOrder, type DeductOrderStockResult, type OrderItemForDeduction } from "./inventory-deduction";
import { isSoldOrderStatus } from "./sold-status";

export async function deductOrderStock(
  admin: SupabaseClient,
  orderId: string,
): Promise<DeductOrderStockResult> {
  const { data: items, error } = await admin
    .from("order_items")
    .select("variant_id, quantity, kind, customization_id, customization_snapshot")
    .eq("order_id", orderId);
  if (error) throw new Error(error.message);
  return deductInventoryForOrder(orderId, (items ?? []) as OrderItemForDeduction[], admin);
}

export async function deductOrderStockOrFlag(
  admin: SupabaseClient,
  orderId: string,
  attempts = 1,
): Promise<{ ok: true; result: DeductOrderStockResult } | { ok: false; error: string }> {
  let error = "";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return { ok: true, result: await deductOrderStock(admin, orderId) };
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      if (attempt < attempts) await new Promise((r) => setTimeout(r, 200 * attempt));
    }
  }

  console.error(`[order-stock] Stock not deducted for order ${orderId}: ${error}`);
  await admin.from("orders").update({ needs_attention: true }).eq("id", orderId);
  await admin.from("order_timeline").insert({
    order_id: orderId,
    event_type: "stock_not_deducted",
    message: `Stock was not taken out for this order: ${error}. Use "Deduct stock" on this page once the cause is fixed.`,
    metadata: { reason: error },
  });
  return { ok: false, error };
}

export async function deductStockWhenSold(
  admin: SupabaseClient,
  orderId: string,
  before: string | null | undefined,
  after: string | null | undefined,
) {
  if (!isSoldOrderStatus(after) || isSoldOrderStatus(before)) return null;
  return deductOrderStockOrFlag(admin, orderId);
}
