import type { SupabaseClient } from "@supabase/supabase-js";

import { tileRead } from "@/lib/account-home/load";
import { loadPillowYear, PILLOW_YEAR_NIGHTS, type PillowYearRead } from "@/lib/account-home/pillow-year";
import { loadSleepNights } from "@/lib/sleep/server";

export function loadPillowYearHome(admin: SupabaseClient, customerId: string, now: Date): Promise<PillowYearRead> {
  const nights = tileRead("sleep nights", async () => (await loadSleepNights(admin, customerId, PILLOW_YEAR_NIGHTS)).map((n) => n.night));
  return loadPillowYear(admin, customerId, now, nights);
}
