import type { SupabaseClient } from "@supabase/supabase-js";
import { neckSupportsIn } from "@/lib/spatial-fillings/filling-groups";

export const NOT_COUNTED = "Made from fillings, not counted";
export const NOT_COUNTED_REFUSAL = "The Cervical Neck Support is made from fillings, so its own stock isn't counted.";
export const NOT_IN_PARTS_LIST =
  "The Cervical Neck Support is made from fillings, so it can't be in a parts list. Remove it, then save again.";

export type NeckSupport = { id: number; name: string; category: string; size: string | null };

export async function loadNeckSupports(
  admin: SupabaseClient,
  itemIds: Iterable<number>,
): Promise<Map<number, NeckSupport>> {
  const ids = [...new Set(itemIds)];
  if (ids.length === 0) return new Map();
  const { data, error } = await admin.from("items").select("id, name, category, size").in("id", ids);
  if (error) throw new Error(error.message);
  return neckSupportsIn((data ?? []) as NeckSupport[]);
}
