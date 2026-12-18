import { supabaseAdmin } from "@/lib/supabase/server";
import { IN_PROGRESS_ORDER_STATUSES } from "@/lib/ecommerce/order-status-filter";

export async function countOrdersInProgress(): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("orders")
    .select("id", { count: "exact", head: true })
    .in("status", [...IN_PROGRESS_ORDER_STATUSES]);
  if (error) throw new Error(error.message);
  return count ?? 0;
}
