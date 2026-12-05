import type { SupabaseClient } from "@supabase/supabase-js";
import { classifyVisit, type VisitSourceFields } from "@/lib/analytics/ai-referrers";
import { singaporeDate } from "@/lib/analytics/channel-mix";
import { getSiteOrigin } from "@/lib/site-url";
import { selectAll } from "@/lib/supabase/select-all";
import {
  backlinkKey,
  isExcludedHost,
  mergeBacklinks,
  type BacklinkRecord,
  type BacklinkSource,
} from "@/lib/seo-metrics/referring-domains";
import { createSupabaseSourceRunStore, recordSourceRun, type SourceRunStore } from "@/lib/seo-metrics/source-runs";

export type ReferralVisit = VisitSourceFields & { started_at: string; landing_path: string | null };

export type BacklinkStore = {
  seen(via: BacklinkSource): Promise<Map<string, { first_seen: string; last_seen: string }>>;
  upsert(rows: BacklinkRecord[]): Promise<void>;
};

export type ReferralStore = BacklinkStore &
  SourceRunStore & {
    latestReferral(): Promise<string | null>;
    referralVisits(sinceIso: string | null): Promise<ReferralVisit[]>;
    storedHosts(): Promise<string[]>;
    deleteHosts(hosts: string[]): Promise<number>;
  };

export type ReferralIngestSummary =
  | { ok: true; visits: number; links: number; written: number; purged: number }
  | { ok: false; error: string };

const PURGE_REFUSED_OVER = 10;

const WEB_HOST = /^[a-z0-9.-]+$/;

function landingUrl(origin: string, path: string | null): string {
  const p = path?.trim();
  return p && p.startsWith("/") && !p.startsWith("//") ? `${origin}${p}` : "";
}

export function referralBacklinks(visits: ReferralVisit[], origin: string): BacklinkRecord[] {
  const rows = new Map<string, BacklinkRecord>();
  for (const v of visits) {
    const host = v.referrer_host?.trim().toLowerCase().replace(/\.$/, "");
    if (!host || !WEB_HOST.test(host) || isExcludedHost(host)) continue;
    if (classifyVisit(v).channel !== "referral") continue;
    const date = singaporeDate(v.started_at);
    const source_url = `https://${host}/`;
    const target_url = landingUrl(origin, v.landing_path);
    const key = backlinkKey(source_url, target_url);
    const prev = rows.get(key);
    rows.set(key, {
      via: "referral",
      source_url,
      target_url,
      source_host: host,
      anchor: "",
      first_seen: prev && prev.first_seen < date ? prev.first_seen : date,
      last_seen: prev && prev.last_seen > date ? prev.last_seen : date,
    });
  }
  return [...rows.values()];
}

export async function saveBacklinks(store: BacklinkStore, via: BacklinkSource, rows: BacklinkRecord[]): Promise<number> {
  const changed = mergeBacklinks(await store.seen(via), rows.filter((r) => r.via === via));
  await store.upsert(changed);
  return changed.length;
}

export async function purgeExcludedHosts(store: Pick<ReferralStore, "storedHosts" | "deleteHosts">): Promise<number> {
  const hosts = [...new Set(await store.storedHosts())];
  const excluded = hosts.filter(isExcludedHost);
  if (excluded.length > PURGE_REFUSED_OVER && excluded.length * 2 > hosts.length) {
    throw new Error(`refused to delete links from ${excluded.length} of ${hosts.length} sites: check isExcludedHost`);
  }
  return excluded.length ? store.deleteHosts(excluded) : 0;
}

const singaporeDayStart = (day: string) => new Date(Date.parse(`${day}T00:00:00+08:00`)).toISOString();

export async function runReferralIngest(
  store: ReferralStore,
  opts: { origin: string; now: string },
): Promise<ReferralIngestSummary> {
  const last = await store.last("referrals");
  try {
    const days = [await store.latestReferral(), last?.ok_at ? singaporeDate(last.ok_at) : null].filter(
      (d): d is string => d !== null,
    );
    const from = days.length ? days.reduce((a, b) => (a > b ? a : b)) : null;
    const visits = await store.referralVisits(from ? singaporeDayStart(from) : null);
    const rows = referralBacklinks(visits, opts.origin);
    const written = await saveBacklinks(store, "referral", rows);
    const purged = await purgeExcludedHosts(store);
    await recordSourceRun(store, "referrals", opts.now, last?.ok_at ?? null, null);
    return { ok: true, visits: visits.length, links: rows.length, written, purged };
  } catch (e) {
    const error = e instanceof Error ? e.message : "referral links failed";
    await recordSourceRun(store, "referrals", opts.now, last?.ok_at ?? null, error);
    return { ok: false, error };
  }
}

const PAGE = 1000;

export function createSupabaseBacklinkStore(admin: SupabaseClient): BacklinkStore {
  return {
    async seen(via) {
      const rows = await selectAll<{ source_url: string; target_url: string; first_seen: string; last_seen: string }>(() =>
        admin
          .from("seo_backlinks")
          .select("source_url, target_url, first_seen, last_seen")
          .eq("via", via)
          .order("source_url", { ascending: true })
          .order("target_url", { ascending: true }),
      );
      return new Map(rows.map((r) => [backlinkKey(r.source_url, r.target_url), r]));
    },
    async upsert(rows) {
      for (let i = 0; i < rows.length; i += PAGE) {
        const { error } = await admin
          .from("seo_backlinks")
          .upsert(rows.slice(i, i + PAGE), { onConflict: "via,source_url,target_url" });
        if (error) throw new Error(`seo_backlinks upsert: ${error.message}`);
      }
    },
  };
}

export function createSupabaseReferralStore(admin: SupabaseClient): ReferralStore {
  return {
    ...createSupabaseBacklinkStore(admin),
    ...createSupabaseSourceRunStore(admin),
    // ponytail: reads every stored link's host each day to find newly excluded ones; past ~100k links, ask
    // Postgres for the distinct hosts (an rpc) instead.
    async storedHosts() {
      const rows = await selectAll<{ source_host: string }>(() =>
        admin
          .from("seo_backlinks")
          .select("source_host")
          .order("via", { ascending: true })
          .order("source_url", { ascending: true })
          .order("target_url", { ascending: true }),
      );
      return [...new Set(rows.map((r) => r.source_host))];
    },
    async deleteHosts(hosts) {
      let deleted = 0;
      for (let i = 0; i < hosts.length; i += 100) {
        const { error, count } = await admin
          .from("seo_backlinks")
          .delete({ count: "exact" })
          .in("source_host", hosts.slice(i, i + 100));
        if (error) throw new Error(`seo_backlinks delete: ${error.message}`);
        deleted += count ?? 0;
      }
      return deleted;
    },
    async latestReferral() {
      const { data, error } = await admin
        .from("seo_backlinks")
        .select("last_seen")
        .eq("via", "referral")
        .order("last_seen", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`seo_backlinks read: ${error.message}`);
      return (data?.last_seen as string | undefined) ?? null;
    },
    async referralVisits(sinceIso) {
      return selectAll<ReferralVisit>(() => {
        const query = admin
          .from("analytics_visits")
          .select("started_at, referrer_host, landing_path, entry_source, entry_medium, entry_click_id_kind, entry_app")
          .not("referrer_host", "is", null);
        return (sinceIso ? query.gte("started_at", sinceIso) : query)
          .order("started_at", { ascending: true })
          .order("id", { ascending: true });
      });
    },
  };
}

export async function runReferralIngestFromEnv(admin: SupabaseClient, now: string): Promise<ReferralIngestSummary> {
  return runReferralIngest(createSupabaseReferralStore(admin), { origin: getSiteOrigin(), now });
}
