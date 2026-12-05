import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSupabaseSourceRunStore,
  recordSourceRun,
  weeklyRunDue,
  type SourceRunStore,
} from "@/lib/seo-metrics/source-runs";

export const AHREFS_DR_FREE_URL = "https://api.ahrefs.com/v3/public/domain-rating-free";
export const DR_VERSION = "dr3";
export const OWN_DOMAIN = "mpillow.com";
export const MAX_COMPETITORS = 20;
export const DR_CREDIT = { text: "Domain Rating by Ahrefs", href: "https://ahrefs.com/" } as const;

export type AuthorityRow = {
  date: string;
  provider: "ahrefs";
  target: string;
  metric: "domain_rating";
  version: string;
  value: number;
};

export type AhrefsDrStore = SourceRunStore & {
  competitors(): Promise<string[]>;
  upsert(rows: AuthorityRow[]): Promise<void>;
};

export type AhrefsDrSummary =
  | { ok: true; skipped: string }
  | { ok: boolean; targets: number; stored: number; error?: string };

const bareDomain = (target: string) =>
  target.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");

export function parseDomainRatings(body: unknown, date: string): AuthorityRow[] {
  const targets = (body as { domain_rating?: { targets?: unknown } } | null)?.domain_rating?.targets;
  if (!Array.isArray(targets)) throw new Error("Ahrefs DR: answer has no domain_rating.targets");
  return targets.flatMap((t: { target?: unknown; domain_rating?: unknown }) =>
    typeof t?.target === "string" && typeof t.domain_rating === "number" && Number.isFinite(t.domain_rating)
      ? [
          {
            date,
            provider: "ahrefs" as const,
            target: bareDomain(t.target),
            metric: "domain_rating" as const,
            version: DR_VERSION,
            value: t.domain_rating,
          },
        ]
      : [],
  );
}

export async function fetchDomainRatings(
  targets: string[],
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const res = await fetchImpl(AHREFS_DR_FREE_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ targets, version: DR_VERSION }),
  });
  if (!res.ok) throw new Error(`Ahrefs DR ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export async function runAhrefsDr(
  store: AhrefsDrStore,
  opts: { now: string; apiKey: string; fetchImpl?: typeof fetch },
): Promise<AhrefsDrSummary> {
  const last = await store.last("ahrefs_dr");
  if (!weeklyRunDue(last?.ok_at ?? null, opts.now)) return { ok: true, skipped: "ran this week" };

  const targets = [...new Set([OWN_DOMAIN, ...(await store.competitors()).map(bareDomain)])].slice(0, 1 + MAX_COMPETITORS);
  try {
    const rows = parseDomainRatings(await fetchDomainRatings(targets, opts.apiKey, opts.fetchImpl), opts.now.slice(0, 10));
    await store.upsert(rows);
    await recordSourceRun(store, "ahrefs_dr", opts.now, last?.ok_at ?? null, null);
    return { ok: true, targets: targets.length, stored: rows.length };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Ahrefs DR failed";
    await recordSourceRun(store, "ahrefs_dr", opts.now, last?.ok_at ?? null, error);
    return { ok: false, targets: targets.length, stored: 0, error };
  }
}

export function createSupabaseAhrefsDrStore(admin: SupabaseClient): AhrefsDrStore {
  return {
    ...createSupabaseSourceRunStore(admin),
    async competitors() {
      const { data, error } = await admin
        .from("seo_competitors")
        .select("domain")
        .eq("active", true)
        .order("created_at", { ascending: true })
        .order("domain", { ascending: true });
      if (error) throw new Error(`seo_competitors read: ${error.message}`);
      return (data ?? []).map((row: { domain: string }) => row.domain);
    },
    async upsert(rows) {
      if (rows.length === 0) return;
      const { error } = await admin
        .from("seo_authority_snapshots")
        .upsert(rows, { onConflict: "date,provider,target,metric,version" });
      if (error) throw new Error(`seo_authority_snapshots upsert: ${error.message}`);
    },
  };
}

export async function runAhrefsDrFromEnv(admin: SupabaseClient, now: string): Promise<AhrefsDrSummary> {
  const apiKey = process.env.AHREFS_API_KEY?.trim();
  if (!apiKey) return { ok: true, skipped: "AHREFS_API_KEY not set" };
  return runAhrefsDr(createSupabaseAhrefsDrStore(admin), { now, apiKey });
}
