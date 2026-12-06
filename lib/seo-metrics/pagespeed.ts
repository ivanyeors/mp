import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { localeUrl } from "@/lib/seo/locale-url";
import {
  createSupabaseSourceRunStore,
  recordSourceRun,
  weeklyRunDue,
  type SourceRunStore,
} from "@/lib/seo-metrics/source-runs";

export const PAGESPEED_ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
export const KEY_PAGE_PATHS = ["", "/shop", "/mp-config", "/mbolster-config", "/guides/neck-pain"] as const;
export const PAGESPEED_TIMEOUT_MS = 60_000;

export type PageSpeedRow = {
  date: string;
  url: string;
  strategy: "mobile";
  lab_score: number | null;
  lab_lcp_ms: number | null;
  lab_cls: number | null;
  lab_tbt_ms: number | null;
  field_lcp_ms: number | null;
  field_inp_ms: number | null;
  field_cls: number | null;
  field_category: string | null;
  lighthouse_version: string | null;
};

export type PageSpeedStore = SourceRunStore & { upsert(rows: PageSpeedRow[]): Promise<void> };

export type PageSpeedSummary =
  | { ok: true; skipped: string }
  | { ok: boolean; measured: number; failed: number; errors: string[] };

type Psi = {
  loadingExperience?: {
    overall_category?: string;
    metrics?: Record<string, { percentile?: number } | undefined>;
  };
  lighthouseResult?: {
    lighthouseVersion?: string;
    categories?: { performance?: { score?: number | null } };
    audits?: Record<string, { numericValue?: number } | undefined>;
  };
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function toPageSpeedRow(body: Psi, url: string, date: string): PageSpeedRow {
  const field = body.loadingExperience?.metrics ?? {};
  const audits = body.lighthouseResult?.audits ?? {};
  const crux = (name: string) => num(field[name]?.percentile);
  const lab = (name: string) => num(audits[name]?.numericValue);
  const cruxCls = crux("CUMULATIVE_LAYOUT_SHIFT_SCORE");
  return {
    date,
    url,
    strategy: "mobile",
    lab_score: num(body.lighthouseResult?.categories?.performance?.score),
    lab_lcp_ms: lab("largest-contentful-paint"),
    lab_cls: lab("cumulative-layout-shift"),
    lab_tbt_ms: lab("total-blocking-time"),
    field_lcp_ms: crux("LARGEST_CONTENTFUL_PAINT_MS"),
    field_inp_ms: crux("INTERACTION_TO_NEXT_PAINT"),
    field_cls: cruxCls === null ? null : cruxCls / 100,
    field_category: body.loadingExperience?.metrics ? (body.loadingExperience.overall_category ?? null) : null,
    lighthouse_version: body.lighthouseResult?.lighthouseVersion ?? null,
  };
}

export async function runPageSpeed(
  store: PageSpeedStore,
  opts: { now: string; apiKey: string; urls: string[]; fetchImpl?: typeof fetch },
): Promise<PageSpeedSummary> {
  const last = await store.last("pagespeed");
  if (!weeklyRunDue(last?.ok_at ?? null, opts.now)) return { ok: true, skipped: "ran this week" };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const date = opts.now.slice(0, 10);

  const results = await Promise.all(
    opts.urls.map(async (url) => {
      const query = new URLSearchParams({ url, strategy: "mobile", category: "performance", key: opts.apiKey });
      try {
        const res = await fetchImpl(`${PAGESPEED_ENDPOINT}?${query}`, { signal: AbortSignal.timeout(PAGESPEED_TIMEOUT_MS) });
        const body = (await res.json()) as Psi & { error?: { message?: string } };
        if (!res.ok) throw new Error(`${res.status} ${body.error?.message ?? ""}`.trim());
        return toPageSpeedRow(body, url, date);
      } catch (e) {
        return new Error(`${url}: ${e instanceof Error ? e.message : "PageSpeed failed"}`);
      }
    }),
  );
  const rows = results.filter((r): r is PageSpeedRow => !(r instanceof Error));
  const errors = results.filter((r): r is Error => r instanceof Error).map((e) => e.message);
  await store.upsert(rows);
  await recordSourceRun(store, "pagespeed", opts.now, last?.ok_at ?? null, errors.length ? errors.join("; ") : null);
  return { ok: errors.length === 0, measured: rows.length, failed: errors.length, errors };
}

export function createSupabasePageSpeedStore(admin: SupabaseClient): PageSpeedStore {
  return {
    ...createSupabaseSourceRunStore(admin),
    async upsert(rows) {
      if (rows.length === 0) return;
      const { error } = await admin.from("seo_page_speed").upsert(rows, { onConflict: "date,url,strategy" });
      if (error) throw new Error(`seo_page_speed upsert: ${error.message}`);
    },
  };
}

export async function runPageSpeedFromEnv(admin: SupabaseClient, now: string): Promise<PageSpeedSummary> {
  const apiKey = process.env.PAGESPEED_API_KEY?.trim();
  if (!apiKey) return { ok: true, skipped: "PAGESPEED_API_KEY not set" };
  return runPageSpeed(createSupabasePageSpeedStore(admin), {
    now,
    apiKey,
    urls: KEY_PAGE_PATHS.map((path) => localeUrl(DEFAULT_LOCALE, path)),
  });
}
