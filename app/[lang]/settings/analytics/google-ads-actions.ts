"use server";

import { assertAdmin } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { loadGoogleAdsReport } from "@/lib/analytics/google-ads-load";
import {
  googleAdsReportWithoutCost,
  parseAdsAttribution,
  type GoogleAdsResponse,
} from "@/lib/analytics/google-ads-report";
import { sgMonthRange } from "@/lib/analytics/sg-calendar";
import { getGa4Config } from "@/lib/google/analytics-data";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function getGoogleAdsReport(input: { from: string; to: string; attribution: string }): Promise<GoogleAdsResponse> {
  const ctx = await assertAdmin("analytics");
  const range = sgMonthRange(input.from, input.to);
  if (!getGa4Config()) return { ok: true, state: "not_configured" };
  const loaded = await loadGoogleAdsReport(supabaseAdmin(), range, parseAdsAttribution(input.attribution));
  if (loaded.kind === "mixed_currency") {
    return { ok: true, state: "mixed_currency", currencies: loaded.currencies, lastSyncedAt: loaded.lastSyncedAt };
  }
  const { report, hasSpend, lastSyncedAt } = loaded;
  const state = hasSpend ? "spend" : "no_spend";
  if (hasPermission(ctx, "costings")) return { ok: true, state, canSeeCost: true, lastSyncedAt, report };
  return { ok: true, state, canSeeCost: false, lastSyncedAt, report: googleAdsReportWithoutCost(report) };
}
