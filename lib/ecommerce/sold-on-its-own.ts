import type { SupabaseClient } from "@supabase/supabase-js";

import { isNeckSupportItem } from "@/lib/spatial-fillings/filling-groups";

export const NOT_SOLD_ALONE = "The Cervical Neck Support is no longer sold on its own. Remove it to continue.";
export const NOT_FOR_THE_SHOP =
  "The Cervical Neck Support only comes inside a Premium pillow, so it can't be sold in the shop.";

export function soldOnItsOwn(item: { category?: string | null; name?: string | null }): boolean {
  return !isNeckSupportItem({ category: item.category, name: item.name ?? "" });
}

export async function itemsNotSoldAlone(
  admin: SupabaseClient,
  itemIds: Iterable<number | null | undefined>,
): Promise<Set<number>> {
  const ids = [...new Set(itemIds)].filter((id): id is number => id != null);
  if (ids.length === 0) return new Set();
  const { data, error } = await admin.from("items").select("id, name, category").in("id", ids);
  if (error) throw new Error(`Couldn't check what is sold on its own: ${error.message}`);
  return new Set(
    ((data ?? []) as Array<{ id: number; name: string; category: string }>)
      .filter((i) => !soldOnItsOwn(i))
      .map((i) => i.id),
  );
}

export async function shopListingRefusal(
  admin: SupabaseClient,
  where: { productId: string } | { variantId: string },
): Promise<{ error: string; status: number } | null> {
  const variants = admin.from("product_variants").select("item_id");
  const { data, error } =
    "productId" in where
      ? await variants.eq("product_id", where.productId)
      : await variants.eq("id", where.variantId);
  if (error) return { error: error.message, status: 500 };
  try {
    const refused = await itemsNotSoldAlone(
      admin,
      ((data ?? []) as Array<{ item_id: number | null }>).map((v) => v.item_id),
    );
    return refused.size > 0 ? { error: NOT_FOR_THE_SHOP, status: 400 } : null;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't check the product", status: 500 };
  }
}
