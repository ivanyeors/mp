import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  retention: vi.fn(),
  socialInbox: vi.fn(),
  urlInspections: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }),
    rpc: async () => ({ data: 0, error: null }),
  }),
}));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/analytics/journey/ga-sync", () => ({ runGaSync: async () => ({ ok: true }) }));
vi.mock("@/lib/seo-metrics/ingest-gsc", () => ({ runGscIngestFromEnv: async () => ({ ok: true }) }));
vi.mock("@/lib/configurator/pre-order-restock", () => ({ runPreOrderRestockNotices: async () => ({ ok: true }) }));
vi.mock("@/lib/reviews/google-sync", () => ({ syncGoogleReviews: async () => ({ ok: true }) }));
vi.mock("@/lib/aftercare/job", () => ({ runAftercareMessages: async () => ({ ok: true }) }));
vi.mock("@/lib/crm/telegram-updates-server", () => ({ runCrmTelegramUpdates: async () => ({ ok: true }) }));
vi.mock("@/lib/social-inbox/status", () => ({ runSocialInboxMaintenance: h.socialInbox }));
vi.mock("@/lib/seo-metrics/inspect-urls", () => ({ runUrlInspectionsFromEnv: h.urlInspections }));
vi.mock("@/app/sitemap", () => ({ default: async () => [] }));
vi.mock("@/lib/support/chat-retention", () => ({ runSupportChatRetention: h.retention }));

const { GET } = await import("@/app/api/cron/results-sla/route");

const tick = async () => {
  const res = await GET(new Request("https://x.test/api/cron/results-sla"));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.CRON_SECRET;
  h.socialInbox.mockResolvedValue({ sweep: { carded: 0 }, tiktok: "not_connected" });
  h.urlInspections.mockResolvedValue({ ok: true, skipped: "test" });
});

describe("the daily job deletes expired website chats", () => {
  it("runs the retention once with the job's clock and reports it as supportChatRetention", async () => {
    h.retention.mockResolvedValue({ deleted: 7 });
    const before = Date.now();
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.supportChatRetention).toEqual({ deleted: 7 });
    expect(h.retention).toHaveBeenCalledOnce();
    const now = h.retention.mock.calls[0][1] as Date;
    expect(now.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(now.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("reports a failing delete and still runs the later steps and answers 200", async () => {
    h.retention.mockResolvedValue({ error: "Could not delete expired website chats: connection reset" });
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.supportChatRetention).toEqual({ error: "Could not delete expired website chats: connection reset" });
    expect(h.urlInspections).toHaveBeenCalledOnce();
    expect(body.urlInspections).toEqual({ ok: true, skipped: "test" });
  });

  it("survives the runner throwing", async () => {
    h.retention.mockRejectedValue(new Error("boom"));
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.supportChatRetention).toEqual({ error: "boom", deleted: 0 });
    expect(h.urlInspections).toHaveBeenCalledOnce();
  });

  it("adds no cron of its own", () => {
    const vercel = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8")) as { crons: unknown[] };
    expect(vercel.crons).toHaveLength(2);
  });
});
