import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ sweep: vi.fn(), notices: vi.fn(), waiting: vi.fn(), weekly: vi.fn() }));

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
vi.mock("@/lib/support/chat", () => ({ sweepStaleAiReplies: h.sweep, retryHandoffNotices: h.notices, postUnansweredHandoffs: h.waiting }));
vi.mock("@/lib/support/chat-weekly-sample", () => ({ postWeeklyAiSample: h.weekly }));

const { GET } = await import("@/app/api/cron/results-sla/route");

beforeEach(() => {
  h.sweep.mockReset();
  h.notices.mockReset();
  h.notices.mockResolvedValue({ posted: 0, failed: 0 });
  h.waiting.mockReset();
  h.waiting.mockResolvedValue({ listed: 0, posted: false });
  h.weekly.mockReset();
  h.weekly.mockResolvedValue({ posted: false, why: "not_monday" });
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

describe("the daily job and Handoffs", () => {
  it("retries unposted Handoff notices and posts the list of Handoffs still waiting, once each", async () => {
    h.sweep.mockResolvedValue({ handedOff: 0 });
    h.notices.mockResolvedValue({ posted: 1, failed: 0 });
    h.waiting.mockResolvedValue({ listed: 3, posted: true });
    const body = (await (await GET(new Request("https://x.test/api/cron/results-sla"))).json()) as Record<string, unknown>;
    expect(h.notices).toHaveBeenCalledTimes(1);
    expect(h.waiting).toHaveBeenCalledTimes(1);
    expect(body.chatHandoffNotices).toEqual({ posted: 1, failed: 0 });
    expect(body.chatHandoffsWaiting).toEqual({ listed: 3, posted: true });
  });

  it("keeps running when the Handoff list fails", async () => {
    h.sweep.mockResolvedValue({ handedOff: 0 });
    h.waiting.mockRejectedValue(new Error("telegram down"));
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    expect(res.status).toBe(200);
    expect(((await res.json()) as Record<string, unknown>).chatHandoffsWaiting).toEqual({ ok: false, error: "telegram down" });
  });
});

describe("the daily job and the weekly AI sample", () => {
  it("asks for the weekly sample once a run with the run's time, and reports it", async () => {
    h.sweep.mockResolvedValue({ handedOff: 0 });
    h.weekly.mockResolvedValue({ posted: true, references: 10 });
    const body = (await (await GET(new Request("https://x.test/api/cron/results-sla"))).json()) as Record<string, unknown>;
    expect(h.weekly).toHaveBeenCalledTimes(1);
    expect(h.weekly.mock.calls[0][0]).toBeInstanceOf(Date);
    expect(body.chatWeeklySample).toEqual({ posted: true, references: 10 });
  });

  it("keeps running when the weekly sample fails", async () => {
    h.sweep.mockResolvedValue({ handedOff: 0 });
    h.weekly.mockRejectedValue(new Error("telegram down"));
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    expect(res.status).toBe(200);
    expect(((await res.json()) as Record<string, unknown>).chatWeeklySample).toEqual({ ok: false, error: "telegram down" });
  });
});
