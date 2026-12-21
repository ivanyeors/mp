import { CUSTOM_COMPOSED_PRODUCT_TYPES } from "@/lib/ecommerce/products";
import { supabaseAdmin } from "@/lib/supabase/server";

export type ProductPickerOption = { id: string; slug: string; title: string; status: string };

type ProductRow = {
  id: string;
  slug: string;
  status: string;
  content: Record<string, { title?: string } | undefined> | null;
};

export function productPickerOption(row: ProductRow): ProductPickerOption {
  const content = row.content ?? {};
  const title = content["en-US"]?.title ?? content.en?.title ?? Object.values(content)[0]?.title;
  return { id: row.id, slug: row.slug, title: title || row.slug, status: row.status };
}

export type ProductPickerFilter = { onlyStatus?: "active"; includeCustomised: boolean };

export const PRODUCT_PICKER_LIMIT = 100;
export const PRODUCT_PICKER_COLUMNS = "id, slug, status, content";

export async function listProductPickerOptions({
  onlyStatus,
  includeCustomised,
}: ProductPickerFilter): Promise<ProductPickerOption[] | null> {
  let query = supabaseAdmin().from("products").select(PRODUCT_PICKER_COLUMNS);
  if (onlyStatus) query = query.eq("status", onlyStatus);
  if (!includeCustomised) {
    query = query.not("product_type", "in", `(${CUSTOM_COMPOSED_PRODUCT_TYPES.join(",")})`);
  }
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .range(0, PRODUCT_PICKER_LIMIT - 1);
  if (error) {
    console.error("[product-picker] products not read:", error.message);
    return null;
  }
  return ((data ?? []) as ProductRow[]).map(productPickerOption);
}
