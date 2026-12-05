import type { SupabaseClient } from "@supabase/supabase-js";

export type WeeklySource = "ahrefs_dr" | "bing" | "pagespeed" | "referrals";

export type SourceRun = { source: WeeklySource; ran_at: string; ok_at: string | null; note: string | null };

export type SourceRunStore = {
  last(source: WeeklySource): Promise<SourceRun | null>;
  record(run: SourceRun): Promise<void>;
};

const DAY_MS = 86_400_000;
const WEEK_LESS_HALF_A_DAY_OF_CRON_DRIFT_MS = 6.5 * DAY_MS;

export function weeklyRunDue(okAt: string | null, now: string): boolean {
  return !okAt || Date.parse(now) - Date.parse(okAt) >= WEEK_LESS_HALF_A_DAY_OF_CRON_DRIFT_MS;
}

export function createSupabaseSourceRunStore(admin: SupabaseClient): SourceRunStore {
  return {
    async last(source) {
      const { data, error } = await admin
        .from("seo_source_runs")
        .select("source, ran_at, ok_at, note")
        .eq("source", source)
        .maybeSingle();
      if (error) throw new Error(`seo_source_runs read: ${error.message}`);
      return (data as SourceRun | null) ?? null;
    },
    async record(run) {
      const { error } = await admin.from("seo_source_runs").upsert(run, { onConflict: "source" });
      if (error) throw new Error(`seo_source_runs write: ${error.message}`);
    },
  };
}

export async function recordSourceRun(
  store: SourceRunStore,
  source: WeeklySource,
  now: string,
  previousOkAt: string | null,
  failure: string | null,
): Promise<void> {
  await store.record({ source, ran_at: now, ok_at: failure ? previousOkAt : now, note: failure });
}
