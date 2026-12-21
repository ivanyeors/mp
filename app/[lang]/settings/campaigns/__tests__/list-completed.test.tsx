import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CampaignListItem, CampaignStats } from "@/lib/email-campaigns/store";
import type { Campaign } from "@/lib/email-campaigns/rules";

const h = vi.hoisted(() => ({ items: [] as CampaignListItem[], calls: [] as string[] }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async () => ({ email: "owner@mpillow.com", memberId: "m1", userId: "u1", permissions: new Set(["campaigns"]) })),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/email-campaigns/store", () => ({
  freezeDueResults: vi.fn(async () => {
    h.calls.push("freeze");
    return 0;
  }),
  listCampaigns: vi.fn(async () => {
    h.calls.push("list");
    return h.items;
  }),
}));
vi.mock("@/lib/email-campaigns/progress-server", () => ({ readCampaignProgress: vi.fn(async () => new Map()) }));
vi.mock("@/lib/email-campaigns/sender", () => ({ readSendingStatus: vi.fn(async () => null) }));
vi.mock("@/lib/email-campaigns/setup", () => ({ campaignSenderSetup: () => ({ origin: "https://mpillow.com" }) }));
vi.mock("../sending-status-card", () => ({ SendingStatusCard: () => null }));
vi.mock("@/components/settings/emails-nav", () => ({ EmailsNav: () => null }));

const { default: EmailCampaignsPage } = await import("../page");
const { NO_STATS } = await vi.importActual<typeof import("@/lib/email-campaigns/store")>("@/lib/email-campaigns/store");

const campaign = (id: string, name: string, more: Partial<Campaign> = {}): Campaign => ({
  id,
  name,
  subject: `${name} subject`,
  preheader: null,
  body: "",
  content: { v: 1, blocks: [], fallbacks: {} },
  greeting: true,
  button: null,
  audience: "subscribed",
  segmentId: null,
  excludeSegmentIds: [],
  includeUnengaged: false,
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
  lockedAt: "2026-11-02T00:00:00Z",
  archivedAt: null,
  createdBy: null,
  ...more,
});
const stats = (more: Partial<CampaignStats>): CampaignStats => ({ ...NO_STATS, ...more });

const render = async () => renderToStaticMarkup(await EmailCampaignsPage({ params: Promise.resolve({ lang: "en-US" }) }));

beforeEach(() => {
  h.calls = [];
  h.items = [];
});

describe("the campaigns list", () => {
  it("writes due final results before it reads the list", async () => {
    await render();
    expect(h.calls).toEqual(["freeze", "list"]);
  });

  it("says Completed with when its results close, or that they are final", async () => {
    h.items = [
      {
        campaign: campaign("a", "We've Moved!", { completedAt: "2026-12-20T00:00:00Z" }),
        stats: stats({ handed: 200, clicked: 20, bought: 3, unsubscribed: 1, resultsFinalAt: "2099-01-18T00:00:00Z" }),
      },
      {
        campaign: campaign("b", "Black Friday", { completedAt: "2026-11-01T00:00:00Z" }),
        stats: stats({ handed: 400, clicked: 10, bought: 8 }),
        final: { finalAt: "2026-12-01T00:00:00Z", countedAt: "2026-12-02T00:00:00Z", stats: stats({}), results: {} as never },
      },
    ];
    const html = await render();
    expect(html).toContain("Completed");
    expect(html).toContain("Measuring until 18 Jan 2099");
    expect(html).toContain("Final results, counted 2 Dec 2026");
    expect(html).toContain("10%");
    expect(html).toContain("1.5%");
    expect(html).toContain("2.5%");
    expect(html).not.toContain("Sent to 200");
  });

  it("still says Sent to n for a campaign that is sending", async () => {
    h.items = [{ campaign: campaign("c", "Restock"), stats: stats({ handed: 50, clicked: 5 }) }];
    const html = await render();
    expect(html).toContain("Sent to 50");
    expect(html).not.toContain("Completed");
  });
});
