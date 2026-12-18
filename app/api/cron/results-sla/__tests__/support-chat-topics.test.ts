import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  retention: vi.fn(),
  topics: vi.fn(),
  themes: vi.fn(),
  weeklySample: vi.fn(),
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
vi.mock("@/lib/support/chat-topic-months", () => ({ runChatTopicMonths: h.topics }));
vi.mock("@/lib/support/chat-themes", async (importOriginal) => ({ ...(await importOriginal<object>()), runChatThemeGrouping: h.themes }));
vi.mock("@/lib/support/chat-weekly-sample", () => ({ postWeeklyAiSample: h.weeklySample }));

const { GET } = await import("@/app/api/cron/results-sla/route");

const tick = async () => {
  const res = await GET(new Request("https://x.test/api/cron/results-sla"));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.CRON_SECRET;
  h.retention.mockResolvedValue({ deleted: 0 });
  h.socialInbox.mockResolvedValue({ sweep: { carded: 0 }, tiktok: "not_connected" });
  h.urlInspections.mockResolvedValue({ ok: true, skipped: "test" });
  h.weeklySample.mockResolvedValue({ posted: false, why: "not_monday" });
  h.themes.mockResolvedValue({ skipped: "not_first_week" });
});

describe("the daily job writes the monthly Chat topic and Flag figures", () => {
  it("runs once with the job's clock and reports supportChatTopics", async () => {
    h.topics.mockResolvedValue({ months: 2 });
    const before = Date.now();
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.supportChatTopics).toEqual({ months: 2 });
    expect(h.topics).toHaveBeenCalledOnce();
    const now = h.topics.mock.calls[0][1] as Date;
    expect(now.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(now.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("reports a failing read and still answers 200 and runs the later steps", async () => {
    h.topics.mockResolvedValue({ error: "Could not read the chat messages of 2026-12: connection reset" });
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.supportChatTopics).toEqual({ error: "Could not read the chat messages of 2026-12: connection reset" });
    expect(h.urlInspections).toHaveBeenCalledOnce();
  });

  it("writes the figures before the weekly sample reads last month's topics, in the same run", async () => {
    const order: string[] = [];
    h.topics.mockImplementation(async () => (order.push("topics"), { months: 2 }));
    h.weeklySample.mockImplementation(async () => (order.push("weeklySample"), { posted: true, references: 0 }));
    const { status } = await tick();
    expect(status).toBe(200);
    expect(order).toEqual(["topics", "weeklySample"]);
  });

  it("survives the runner throwing", async () => {
    h.topics.mockRejectedValue(new Error("boom"));
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.supportChatTopics).toEqual({ error: "boom" });
  });
});

describe("the daily job groups last month's other questions into Themes", () => {
  it("runs after the topic figures with the job's clock and reports supportChatThemes", async () => {
    const order: string[] = [];
    h.topics.mockImplementation(async () => (order.push("topics"), { months: 2 }));
    h.themes.mockImplementation(async () => (order.push("themes"), { month: "2026-11", questions: 12, customers: 10, sampled: false, themes: 1, tokens: null }));
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(order).toEqual(["topics", "themes"]);
    expect(body.supportChatThemes).toMatchObject({ month: "2026-11", themes: 1 });
    expect((h.themes.mock.calls[0][1] as Date).getTime()).toBe((h.topics.mock.calls[0][1] as Date).getTime());
  });

  it("runs last, after the retention deletion and the page inspections", async () => {
    const order: string[] = [];
    h.topics.mockResolvedValue({ months: 2 });
    h.retention.mockImplementation(async () => (order.push("retention"), { deleted: 0 }));
    h.urlInspections.mockImplementation(async () => (order.push("urlInspections"), { ok: true, skipped: "test" }));
    h.weeklySample.mockImplementation(async () => (order.push("weeklySample"), { posted: false, why: "not_monday" }));
    h.themes.mockImplementation(async () => (order.push("themes"), { skipped: "not_first_week" }));
    const { status } = await tick();
    expect(status).toBe(200);
    expect(order.at(-1)).toBe("themes");
    expect(order.indexOf("themes")).toBeGreaterThan(order.indexOf("retention"));
    expect(order.indexOf("themes")).toBeGreaterThan(order.indexOf("urlInspections"));
  });

  it.each([
    [200_000, { skipped: "no_time_left" }, 0],
    [171_000, { skipped: "no_time_left" }, 0],
    [160_000, { skipped: "not_first_week" }, 1],
  ] as const)("after %i ms of the job's 300 s, reports %o and calls the grouping %i times", async (spent, expected, calls) => {
    let clock = 1_700_000_000_000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => clock);
    try {
      h.topics.mockResolvedValue({ months: 2 });
      h.retention.mockImplementation(async () => ((clock += spent), { deleted: 0 }));
      h.themes.mockResolvedValue({ skipped: "not_first_week" });
      const { status, body } = await tick();
      expect(status).toBe(200);
      expect(body.supportChatThemes).toEqual(expected);
      expect(h.themes).toHaveBeenCalledTimes(calls);
    } finally {
      spy.mockRestore();
    }
  });

  it("answers 200 and runs the later steps when the grouping refuses", async () => {
    h.topics.mockResolvedValue({ months: 2 });
    h.themes.mockResolvedValue({ error: "the grouping call stopped: refusal" });
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.supportChatThemes).toEqual({ error: "the grouping call stopped: refusal" });
    expect(h.urlInspections).toHaveBeenCalledOnce();
  });

  it("survives the grouping throwing", async () => {
    h.topics.mockResolvedValue({ months: 2 });
    h.themes.mockRejectedValue(new Error("boom"));
    const { status, body } = await tick();
    expect(status).toBe(200);
    expect(body.supportChatThemes).toEqual({ error: "boom" });
  });
});
