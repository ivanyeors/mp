import type { SupabaseClient } from "@supabase/supabase-js";

import { sgDate } from "@/lib/analytics/sg-calendar";
import { loadCareState } from "@/lib/care/server";
import { careAmounts, readActivityAmounts } from "@/lib/points/activity";

import type { CareHome } from "./care";

export async function loadCareHome(admin: SupabaseClient, customerId: string, now: Date): Promise<CareHome> {
  const today = sgDate(now);
  const [state, amounts] = await Promise.all([loadCareState(admin, customerId, today), readActivityAmounts(admin, customerId)]);
  return { today, washDay: state.washDay, pillows: state.pillows, ticks: state.ticks, amounts: careAmounts(amounts) };
}
