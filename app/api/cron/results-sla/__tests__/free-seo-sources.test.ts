import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const upserted = vi.hoisted(() => [] as { table: string; row: unknown }[]);
const storedBacklinks = vi.hoisted(() => [] as Record<string, string>[]);

vi.mock("@/lib/supabase/server", () => {
  const emptyQuery = (table: string) => {
    const q: Record<string, unknown> = {
      range: async () => ({ data: table === "seo_backlinks" ? storedBacklinks : [], error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
      upsert: async (row: unknown) => {
        upserted.push({ table, row });
        return { error: null };
      },
    };
    for (const step of ["select", "eq", "not", "gte", "order", "limit"]) q[step] = () => q;
    return q;
  };
  return {
    supabaseAdmin: () => ({
      from: (table: string) =>
        table === "seo_backlinks" || table === "analytics_visits" || table === "seo_source_runs"
          ? emptyQuery(table)
          : { select: () => ({ in: async () => ({ data: [], error: null }) }) },
      rpc: async () => ({ data: null, error: null }),
    }),
  };
});
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/analytics/journey/ga-sync", () => ({ runGaSync: async () => ({ ok: true }) }));
vi.mock("@/lib/seo-metrics/ingest-gsc", () => ({ runGscIngestFromEnv: async () => ({ ok: true }) }));
vi.mock("@/lib/configurator/pre-order-restock", () => ({ runPreOrderRestockNotices: async () => ({ ok: true }) }));
vi.mock("@/lib/reviews/google-sync", () => ({ syncGoogleReviews: async () => ({ ok: true }) }));
vi.mock("@/lib/aftercare/job", () => ({ runAftercareMessages: async () => ({ ok: true }) }));
vi.mock("@/lib/crm/telegram-updates-server", () => ({ runCrmTelegramUpdates: async () => ({ ok: true }) }));

const { GET } = await import("@/app/api/cron/results-sla/route");

const KEYS = ["AHREFS_API_KEY", "BING_WEBMASTER_API_KEY", "PAGESPEED_API_KEY", "VERCEL_ENV", "CRON_SECRET"] as const;

describe("the free search sources in the daily cron", () => {
  const fetched: string[] = [];
  beforeEach(() => {
    for (const key of KEYS) vi.stubEnv(key, "");
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      fetched.push(String(input));
      throw new Error("no network in tests");
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetched.length = 0;
    storedBacklinks.length = 0;
  });

  it("without keys, and off production, each one says why it skipped and nothing calls out", async () => {
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ahrefsDr).toEqual({ ok: true, skipped: "AHREFS_API_KEY not set" });
    expect(body.bingWebmaster).toEqual({ ok: true, skipped: "BING_WEBMASTER_API_KEY not set" });
    expect(body.pageSpeed).toEqual({ ok: true, skipped: "PAGESPEED_API_KEY not set" });
    expect(body.siteAudit).toEqual({ ok: true, skipped: "runs on production only" });
    expect(fetched.filter((url) => /ahrefs|bing\.com|googleapis|mpillow\.com/.test(url))).toEqual([]);
  });

  it("adds referral links from our own visits every day, needing no key", async () => {
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.referralLinks).toEqual({ ok: true, visits: 0, links: 0, written: 0, purged: 0 });
    expect(upserted.filter((u) => u.table === "seo_source_runs").map((u) => u.row)).toContainEqual(
      expect.objectContaining({ source: "referrals", note: null }),
    );
  });

  it("logs a source that reports a failure without throwing, so a refused clean-up is not silent", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const host of ["checkout.stripe.com", "mail.yahoo.com"]) {
      storedBacklinks.push({ via: "bing", source_url: `https://${host}/x`, target_url: "https://www.mpillow.com/", source_host: host, first_seen: "2026-12-01", last_seen: "2026-12-01" });
    }
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    const body = (await res.json()) as Record<string, unknown>;
    const refused = { ok: false, error: "refused to delete links from 2 of 2 sites: check isExcludedHost" };
    expect(body.referralLinks).toEqual(refused);
    expect(logged).toHaveBeenCalledWith("results-sla: referral links failed:", refused);
  });
});
