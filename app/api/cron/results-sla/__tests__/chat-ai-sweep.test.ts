import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ sweep: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }),
    rpc: async () => ({ data: null, error: null }),
  }),
}));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/analytics/journey/ga-sync", () => ({ runGaSync: async () => ({ ok: true }) }));
vi.mock("@/lib/seo-metrics/ingest-gsc", () => ({ runGscIngestFromEnv: async () => ({ ok: true }) }));
vi.mock("@/lib/configurator/pre-order-restock", () => ({ runPreOrderRestockNotices: async () => ({ ok: true }) }));
vi.mock("@/lib/reviews/google-sync", () => ({ syncGoogleReviews: async () => ({ ok: true }) }));
vi.mock("@/lib/aftercare/job", () => ({ runAftercareMessages: async () => ({ ok: true }) }));
vi.mock("@/lib/crm/telegram-updates-server", () => ({ runCrmTelegramUpdates: async () => ({ ok: true }) }));
vi.mock("@/lib/support/chat", () => ({ sweepStaleAiReplies: h.sweep }));

const { GET } = await import("@/app/api/cron/results-sla/route");

beforeEach(() => {
  h.sweep.mockReset();
  delete process.env.CRON_SECRET;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the daily job and stale AI replies", () => {
  it("hands off every chat whose AI reply went stale, once per run, and reports it", async () => {
    h.sweep.mockResolvedValue({ handedOff: 2 });
    const before = Date.now();
    const body = (await (await GET(new Request("https://x.test/api/cron/results-sla"))).json()) as Record<string, unknown>;
    expect(h.sweep).toHaveBeenCalledTimes(1);
    expect((h.sweep.mock.calls[0][0] as Date).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(body.chatAiSweep).toEqual({ handedOff: 2 });
  });

  it("keeps running the other jobs when the sweep fails", async () => {
    h.sweep.mockRejectedValue(new Error("db down"));
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    expect(res.status).toBe(200);
    expect(((await res.json()) as Record<string, unknown>).chatAiSweep).toEqual({ ok: false, error: "db down" });
  });
});
