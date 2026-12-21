"use server";

import { assertAdmin } from "@/lib/auth/admin";
import { supabaseAdmin } from "@/lib/supabase/server";
import { selectAll } from "@/lib/supabase/select-all";
import { singaporeDate } from "@/lib/analytics/channel-mix";
import { DR_VERSION } from "@/lib/seo-metrics/ahrefs-dr";
import {
  buildAuthority,
  DR_CHANGE_DAYS,
  MAX_COMPETITORS,
  parseCompetitorDomain,
  validateCompetitor,
  type AuthoritySnapshot,
  type CompetitorInput,
  type CompetitorRow,
} from "@/lib/seo-metrics/authority";
import { buildReferringDomains, LOST_AFTER_DAYS, type StoredBacklink } from "@/lib/seo-metrics/referring-domains";
import { parseSearchHealthRange, searchHealthWindow } from "@/lib/seo-metrics/search-health-range";
import { createSupabaseSourceRunStore } from "@/lib/seo-metrics/source-runs";

const MAX_LISTED_DOMAINS = 100;

function windowFor(rawRange: string) {
  const range = parseSearchHealthRange(rawRange);
  return { range, ...searchHealthWindow(range, singaporeDate(new Date().toISOString())) };
}

async function activeCompetitors(): Promise<CompetitorRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("seo_competitors")
    .select("domain, label")
    .eq("active", true)
    .order("created_at", { ascending: true })
    .order("domain", { ascending: true });
  if (error) throw new Error(`Competitors: ${error.message}`);
  return (data ?? []) as CompetitorRow[];
}

export async function getAuthority(input: { range: string }) {
  await assertAdmin("analytics");
  const { range, from, to } = windowFor(input?.range);
  const admin = supabaseAdmin();
  const [snapshots, competitors] = await Promise.all([
    selectAll<AuthoritySnapshot>(() =>
      admin
        .from("seo_authority_snapshots")
        .select("date, provider, target, metric, version, value")
        .eq("provider", "ahrefs")
        .eq("metric", "domain_rating")
        .eq("version", DR_VERSION)
        .order("date", { ascending: true })
        .order("target", { ascending: true }),
    ),
    activeCompetitors(),
  ]);
  return {
    range,
    from,
    to,
    changeDays: DR_CHANGE_DAYS,
    maxCompetitors: MAX_COMPETITORS,
    ...buildAuthority(snapshots.map((s) => ({ ...s, value: Number(s.value) })), { from, to, competitors }),
  };
}

export async function addCompetitor(input: CompetitorInput): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin("analytics-edit");
  const parsed = validateCompetitor(input, (await activeCompetitors()).map((c) => c.domain));
  if (!parsed.ok) return parsed;
  const { error } = await supabaseAdmin()
    .from("seo_competitors")
    .upsert({ ...parsed.value, active: true }, { onConflict: "domain" });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function removeCompetitor(domain: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin("analytics-edit");
  const parsed = parseCompetitorDomain(domain);
  if (!parsed.ok) return parsed;
  const { error } = await supabaseAdmin().from("seo_competitors").delete().eq("domain", parsed.domain);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function getReferringDomains(input: { range: string }) {
  await assertAdmin("analytics");
  const { range, from, to } = windowFor(input?.range);
  const admin = supabaseAdmin();
  const runs = createSupabaseSourceRunStore(admin);
  const [rows, bingRun, referralRun] = await Promise.all([
    selectAll<StoredBacklink>(() =>
      admin
        .from("seo_backlinks")
        .select("via, source_url, target_url, source_host, first_seen, last_seen")
        .order("via", { ascending: true })
        .order("source_url", { ascending: true })
        .order("target_url", { ascending: true }),
    ),
    runs.last("bing"),
    runs.last("referrals"),
  ]);
  const report = buildReferringDomains(rows, { from, to, bingOkOn: bingRun?.ok_at?.slice(0, 10) ?? null });
  return {
    range,
    from,
    to,
    hasData: rows.length > 0,
    lostAfterDays: LOST_AFTER_DAYS,
    referralProblem: referralRun?.note ? { day: singaporeDate(referralRun.ran_at), note: referralRun.note } : null,
    ...report,
    newDomains: report.newDomains.slice(0, MAX_LISTED_DOMAINS),
    lostDomains: report.lostDomains.slice(0, MAX_LISTED_DOMAINS),
  };
}
