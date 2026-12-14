import type { SupabaseClient } from "@supabase/supabase-js";

export function holdClockStart(createdAt: string, cardAuthorisedAt: string | null | undefined): string {
  return cardAuthorisedAt ?? createdAt;
}

// ponytail: read apart from the job's main query so the daily job still runs on a
// database without the card_authorized_at migration (it then counts from created_at,
// as it always did). Fold the column into the main select once the migration is live.
export async function loadCardAuthorisedAt(admin: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (ids.length === 0) return found;
  try {
    const { data, error } = await admin
      .from("mp_config_responses")
      .select("id, card_authorized_at")
      .in("id", ids)
      .not("card_authorized_at", "is", null);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) found.set(String(row.id), String(row.card_authorized_at));
  } catch (e) {
    console.error("[results-sla] card_authorized_at not readable, counting from created_at", e);
  }
  return found;
}
