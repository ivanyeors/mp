import type { SupabaseClient } from "@supabase/supabase-js";
import { alterationBaseId, type StockItem } from "./alteration-stock";

export async function loadAlterationBases(
  admin: SupabaseClient,
  itemIds: Iterable<number>,
): Promise<Map<number, number>> {
  const ids = [...new Set(itemIds)];
  if (ids.length === 0) return new Map();
  const { data, error } = await admin.from("items").select("id, category, alteration_of_item_id").in("id", ids);
  if (error) throw new Error(error.message);
  const bases = new Map<number, number>();
  for (const item of (data ?? []) as StockItem[]) {
    const baseId = alterationBaseId(item);
    if (baseId !== null) bases.set(Number(item.id), baseId);
  }
  return bases;
}
