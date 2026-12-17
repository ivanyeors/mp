import { supabaseAdmin } from "@/lib/supabase/server";

export async function countPaidOrdersNeedingAttention(): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("needs_attention", true)
    .not("paid_at", "is", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}
