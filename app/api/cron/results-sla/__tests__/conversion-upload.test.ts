import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.hoisted(() => ({ run: async (): Promise<unknown> => ({ ok: true, skipped: "not set" }) }));

vi.mock("@/lib/supabase/server", () => {
  const emptyQuery = () => {
    const q: Record<string, unknown> = {
      range: async () => ({ data: [], error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
      upsert: async () => ({ error: null }),
    };
    for (const step of ["select", "eq", "not", "gte", "order", "limit"]) q[step] = () => q;
    return q;
  };
  return {
    supabaseAdmin: () => ({
      from: (table: string) =>
        table === "seo_backlinks" || table === "analytics_visits" || table === "seo_source_runs"
          ? emptyQuery()
          : { select: () => ({ in: async () => ({ data: [], error: null }) }) },
      rpc: async () => ({ data: null, error: null }),
    }),
  };
});
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/analytics/journey/ga-sync", () => ({ runGaSync: async () => ({ ok: true }) }));
vi.mock("@/lib/seo-metrics/ingest-gsc", () => ({ runGscIngestFromEnv: async () => ({ ok: true, gsc: "ran" }) }));
vi.mock("@/lib/configurator/pre-order-restock", () => ({ runPreOrderRestockNotices: async () => ({ ok: true }) }));
vi.mock("@/lib/reviews/google-sync", () => ({ syncGoogleReviews: async () => ({ ok: true }) }));
vi.mock("@/lib/aftercare/job", () => ({ runAftercareMessages: async () => ({ ok: true }) }));
vi.mock("@/lib/crm/telegram-updates-server", () => ({ runCrmTelegramUpdates: async () => ({ ok: true }) }));
vi.mock("@/lib/analytics/ad-conversions/upload", () => ({ runConversionUploadFromEnv: () => upload.run() }));

const { GET } = await import("@/app/api/cron/results-sla/route");

describe("the Google Ads conversion upload in the daily cron", () => {
  beforeEach(() => {
    for (const key of ["AHREFS_API_KEY", "BING_WEBMASTER_API_KEY", "PAGESPEED_API_KEY", "VERCEL_ENV", "CRON_SECRET"]) {
      vi.stubEnv(key, "");
    }
    vi.stubGlobal("fetch", async () => {
      throw new Error("no network in tests");
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports its result beside the other jobs", async () => {
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.adConversions).toEqual({ ok: true, skipped: "not set" });
  });

  it("a failing upload is reported and the jobs after it still run", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    upload.run = async () => {
      throw new Error("Data Manager 403: PERMISSION_DENIED");
    };
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    const body = (await res.json()) as Record<string, unknown>;
    expect(res.status).toBe(200);
    expect(body.adConversions).toEqual({ ok: false, error: "Data Manager 403: PERMISSION_DENIED" });
    expect(body.gscIngest).toEqual({ ok: true, gsc: "ran" });
    expect(body.referralLinks).toMatchObject({ ok: true });
    expect(logged).toHaveBeenCalledWith(
      "results-sla: Google Ads conversion upload failed:",
      "Data Manager 403: PERMISSION_DENIED",
    );
  });
});
