import type { SupabaseClient } from "@supabase/supabase-js";

export const VISIT_POINTS_KEY = "points_visit";
export const DEFAULT_VISIT_POINTS = 50;

export function visitPointsFrom(value: string | null | undefined): number {
  const v = value?.trim() ?? "";
  if (!/^\d{1,6}$/.test(v)) return DEFAULT_VISIT_POINTS;
  return Number(v);
}

export async function readVisitPoints(admin: SupabaseClient): Promise<number> {
  const { data, error } = await admin.from("site_settings").select("value").eq("key", VISIT_POINTS_KEY).maybeSingle();
  if (error) throw new Error(`Could not read ${VISIT_POINTS_KEY}: ${error.message}`);
  return visitPointsFrom((data as { value?: string | null } | null)?.value);
}
