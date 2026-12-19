import type { SupabaseClient } from "@supabase/supabase-js";

import { SLEEP_FEELS, type SleepFeel, type SleepLog, type SleepNight } from "./nights";

type NightRow = { night: string; bedtime: string; woke_at: string; feel: string | null };

const hhmm = (t: string) => String(t).slice(0, 5);
const isFeel = (v: unknown): v is SleepFeel => (SLEEP_FEELS as readonly unknown[]).includes(v);

export async function loadSleepNights(admin: SupabaseClient, customerId: string, nights: number): Promise<SleepNight[]> {
  const { data, error } = await admin
    .from("sleep_nights")
    .select("night, bedtime, woke_at, feel")
    .eq("customer_id", customerId)
    .order("night", { ascending: false })
    .limit(Math.max(0, Math.trunc(nights)));
  if (error) throw new Error(`Could not read the sleep log: ${error.message}`);
  return ((data ?? []) as NightRow[]).map((r) => ({
    night: String(r.night).slice(0, 10),
    bedtime: hhmm(r.bedtime),
    wokeAt: hhmm(r.woke_at),
    feel: isFeel(r.feel) ? r.feel : null,
  }));
}

export async function logSleepNight(admin: SupabaseClient, customerId: string, log: SleepLog): Promise<number> {
  const { data, error } = await admin.rpc("log_sleep_night", {
    p_customer_id: customerId,
    p_night: log.night,
    p_bedtime: log.bedtime,
    p_woke_at: log.wokeAt,
    p_feel: log.feel,
  });
  if (error) throw new Error(`Could not save the night: ${error.message}`);
  return Number.isFinite(Number(data)) ? Math.round(Number(data)) : 0;
}

export async function deleteSleepNights(admin: SupabaseClient, customerId: string): Promise<void> {
  const { error } = await admin.from("sleep_nights").delete().eq("customer_id", customerId);
  if (error) throw new Error(`Could not delete the sleep log: ${error.message}`);
}
