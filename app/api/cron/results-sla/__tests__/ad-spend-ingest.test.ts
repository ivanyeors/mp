import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  adSpend: vi.fn(),
  gsc: vi.fn(),
  crmTelegram: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({ in: async () => ({ data: [], error: null }) }),
    }),
    rpc: async () => ({ data: 0, error: null }),
  }),
}));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/analytics/journey/ga-sync", () => ({ runGaSync: async () => ({ ok: true }) }));
vi.mock("@/lib/seo-metrics/ingest-gsc", () => ({ runGscIngestFromEnv: h.gsc }));
vi.mock("@/lib/analytics/ad-spend/ingest", () => ({ runAdSpendIngestFromEnv: h.adSpend }));
vi.mock("@/lib/configurator/pre-order-restock", () => ({ runPreOrderRestockNotices: async () => ({ ok: true }) }));
vi.mock("@/lib/reviews/google-sync", () => ({ syncGoogleReviews: async () => ({ ok: true }) }));
vi.mock("@/lib/aftercare/job", () => ({ runAftercareMessages: async () => ({ ok: true }) }));
vi.mock("@/lib/crm/telegram-updates-server", () => ({ runCrmTelegramUpdates: h.crmTelegram }));

const { GET } = await import("@/app/api/cron/results-sla/route");

const tick = async () => {
  const res = await GET(new Request("https://x.test/api/cron/results-sla"));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  delete process.env.CRON_SECRET;
  h.gsc.mockResolvedValue({ ok: true });
  h.adSpend.mockResolvedValue({ ok: true, skipped: "not configured" });
  h.crmTelegram.mockResolvedValue({ ok: true });
});

describe("the Google Ads spend import in the daily cron", () => {
  it("chains beside the Search Console import, once, with the job's clock", async () => {
    const sla = readFileSync(join(process.cwd(), "app/api/cron/results-sla/route.ts"), "utf8");
    const gsc = sla.search(/await runGscIngestFromEnv\(admin\)/);
    const adSpend = sla.search(/await runAdSpendIngestFromEnv\(admin, now\)/);
    expect(gsc).toBeGreaterThan(0);
    expect(adSpend).toBeGreaterThan(gsc);
    const before = Date.now();
    const { body } = await tick();
    expect(h.adSpend).toHaveBeenCalledOnce();
    const [, now] = h.adSpend.mock.calls[0] as [unknown, Date];
    expect(now.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(body.adSpendIngest).toEqual({ ok: true, skipped: "not configured" });
  });

  it("reports its own failure and still runs the jobs after it", async () => {
    h.adSpend.mockRejectedValue(new Error("GA4 Data API 403: no access"));
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.adSpendIngest).toEqual({ ok: false, error: "GA4 Data API 403: no access" });
    expect(console.error).toHaveBeenCalledWith("results-sla: Google Ads spend import failed:", "GA4 Data API 403: no access");
    expect(body.gscIngest).toEqual({ ok: true });
    expect(h.crmTelegram).toHaveBeenCalledOnce();
    expect(body.crmTelegram).toEqual({ ok: true });
  });

  it("logs a failure it reports without throwing, such as a property not on Singapore time", async () => {
    const refused = { ok: false, error: "GA4 property time zone is America/Los_Angeles; set it to Asia/Singapore" };
    h.adSpend.mockResolvedValue(refused);
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.adSpendIngest).toEqual(refused);
    expect(console.error).toHaveBeenCalledWith("results-sla: Google Ads spend import failed:", refused.error);
    expect(h.crmTelegram).toHaveBeenCalledOnce();
  });

  it("still runs when the Search Console import before it fails", async () => {
    h.gsc.mockRejectedValue(new Error("Search Console 500"));
    h.adSpend.mockResolvedValue({ ok: true, rows: 4 });
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.gscIngest).toEqual({ ok: false, error: "Search Console 500" });
    expect(h.adSpend).toHaveBeenCalledOnce();
    expect(body.adSpendIngest).toEqual({ ok: true, rows: 4 });
  });
});
