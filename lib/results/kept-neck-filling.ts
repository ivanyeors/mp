import type { SupabaseClient } from "@supabase/supabase-js";
import { lookupPlacementKinds } from "@/lib/bom-sanitizer";
import { CHOOSE_NECK_FILLING } from "@/lib/spatial-fillings";

export async function keptNeckFillingError(
  admin: SupabaseClient,
  resultId: string,
  templateId: number | null,
): Promise<{ status: number; error: string } | null> {
  const snapshot = await admin.from("result_filling_placements").select("item_id, made_of_item_id").eq("result_id", resultId);
  if (snapshot.error) return { status: 500, error: snapshot.error.message };
  let kept = (snapshot.data ?? []) as Array<{ item_id: number; made_of_item_id?: number | null }>;
  if (kept.length === 0 && templateId != null) {
    const lines = await admin.from("bom_template_lines").select("item_id").eq("template_id", templateId);
    if (lines.error) return { status: 500, error: lines.error.message };
    kept = (lines.data ?? []) as Array<{ item_id: number }>;
  }
  const unanswered = [...new Set(kept.filter((r) => r.made_of_item_id == null).map((r) => Number(r.item_id)))];
  if (unanswered.length === 0) return null;
  const kinds = await lookupPlacementKinds(admin, unanswered);
  if (!kinds.ok) return { status: 500, error: kinds.error };
  return unanswered.some((id) => kinds.byId.get(id) === "neck_support") ? { status: 400, error: CHOOSE_NECK_FILLING } : null;
}
