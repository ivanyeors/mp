import type { SupabaseClient } from "@supabase/supabase-js";

import { WEEK_NIGHTS, type SleepHome } from "@/lib/account-home/sleep";
import { sgDate } from "@/lib/analytics/sg-calendar";
import type { SgDay } from "@/lib/care/schedule";
import { readActivityAmounts } from "@/lib/points/activity";
import { loggableNights } from "@/lib/sleep/nights";
import { loadSleepNights } from "@/lib/sleep/server";

async function readPaidNights(admin: SupabaseClient, customerId: string, nights: readonly SgDay[]): Promise<SgDay[]> {
  const { data, error } = await admin
    .from("points_ledger")
    .select("activity_key")
    .eq("customer_id", customerId)
    .eq("kind", "sleep_logged")
    .in("activity_key", [...nights]);
  if (error) throw new Error(`Could not read the points for sleep: ${error.message}`);
  return ((data ?? []) as { activity_key: string | null }[]).flatMap((r) => (r.activity_key ? [r.activity_key] : []));
}

export async function loadSleepHome(admin: SupabaseClient, customerId: string, now: Date): Promise<SleepHome> {
  const today = sgDate(now);
  const [nights, amounts, paidNights] = await Promise.all([
    loadSleepNights(admin, customerId, WEEK_NIGHTS),
    readActivityAmounts(admin, customerId),
    readPaidNights(admin, customerId, loggableNights(today)),
  ]);
  return { today, nights, perNight: amounts.sleepNight, paidNights };
}
