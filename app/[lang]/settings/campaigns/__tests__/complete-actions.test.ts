import { beforeEach, describe, expect, it, vi } from "vitest";
import { FIRST_CAMPAIGN_DRAFT, type Campaign } from "@/lib/email-campaigns/rules";
import { KEEP_SENDING_OFF } from "@/lib/email-campaigns/keep-sending";

const ID = "5a1d3c2e-7b4f-4e6a-9c8d-0f1e2d3c4b5a";

const h = vi.hoisted(() => ({
  campaign: null as unknown as Campaign | null,
  completed: [] as string[],
  completeAnswer: "2026-12-21T06:00:00.000Z" as string | null,
  frozen: [] as (string | undefined)[],
  freezeWrites: 0,
  audits: [] as Record<string, unknown>[],
  planned: 0,
  keepSendingSaved: 0,
}));

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async () => ({ permissions: new Set(["campaigns"]), email: "owner@mpillow.com", memberId: "m1", userId: "u1" })),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn(async (a: Record<string, unknown>) => void h.audits.push(a)) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/email-campaigns/audience-refusal", () => ({ audienceRefusal: vi.fn(async () => null) }));
vi.mock("@/lib/email-campaigns/sender", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email-campaigns/sender")>()),
  planWave: vi.fn(async () => {
    h.planned++;
    throw new Error("should not plan");
  }),
}));
vi.mock("@/lib/email-campaigns/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email-campaigns/store")>()),
  getCampaign: vi.fn(async () => h.campaign),
  completeCampaign: vi.fn(async (_admin: unknown, id: string) => {
    h.completed.push(id);
    return h.completeAnswer;
  }),
  freezeDueResults: vi.fn(async (_admin: unknown, id?: string) => {
    h.frozen.push(id);
    return h.freezeWrites;
  }),
  getCampaignStats: vi.fn(async () => ({ handed: 240, resultsFinalAt: "2027-01-20T06:00:00.000Z" })),
  saveKeepSending: vi.fn(async () => {
    h.keepSendingSaved++;
    return KEEP_SENDING_OFF;
  }),
}));

const { completeCampaignAction, changeKeepSending, planCampaignWave } = await import("../actions");

const campaign = (over: Partial<Campaign> = {}): Campaign => ({
  ...FIRST_CAMPAIGN_DRAFT,
  id: ID,
  name: "We've Moved!",
  createdAt: "2026-11-23T08:21:50Z",
  updatedAt: "2026-11-23T14:04:48Z",
  lockedAt: "2026-11-24T02:00:00Z",
  archivedAt: null,
  completedAt: null,
  createdBy: null,
  keepSending: { ...KEEP_SENDING_OFF, on: true, dailyCap: 20, holdoutAt: "2026-12-01T00:00:00Z" },
  ...over,
});

beforeEach(() => {
  h.campaign = campaign();
  h.completed = [];
  h.completeAnswer = "2026-12-21T06:00:00.000Z";
  h.frozen = [];
  h.freezeWrites = 0;
  h.audits = [];
  h.planned = 0;
  h.keepSendingSaved = 0;
});

describe("completeCampaignAction (ADR 0073)", () => {
  it("completes a started campaign, tries its final results at once, and audits what it turned off", async () => {
    const r = await completeCampaignAction(ID);
    expect(r).toEqual({ ok: true, completedAt: "2026-12-21T06:00:00.000Z", final: false });
    expect(h.completed).toEqual([ID]);
    expect(h.frozen).toEqual([ID]);
    expect(h.audits).toEqual([
      expect.objectContaining({
        action: "email_campaign.complete",
        entityType: "email_campaign",
        entityId: ID,
        before: { keep_sending: true, keep_sending_paused_at: null, holdout_at: "2026-12-01T00:00:00Z" },
        after: { completed_at: "2026-12-21T06:00:00.000Z", handed: 240, results_final_at: "2027-01-20T06:00:00.000Z", final: false },
      }),
    ]);
  });

  it("says when its results were final at once", async () => {
    h.freezeWrites = 1;
    expect(await completeCampaignAction(ID)).toMatchObject({ ok: true, final: true });
  });

  it("refuses a draft, an archived or a completed campaign, and one that does not exist, changing nothing", async () => {
    for (const [c, error] of [
      [campaign({ lockedAt: null }), /draft has sent nothing/],
      [campaign({ archivedAt: "2026-12-01T00:00:00Z" }), /archived/],
      [campaign({ completedAt: "2026-12-01T00:00:00Z" }), /already completed/],
      [null, /does not exist/],
    ] as const) {
      h.campaign = c;
      const r = await completeCampaignAction(ID);
      expect(r).toMatchObject({ ok: false, error: expect.stringMatching(error) });
    }
    expect(h.completed).toEqual([]);
    expect(h.audits).toEqual([]);
  });

  it("refuses when the row changed under it (completed or archived elsewhere), auditing nothing", async () => {
    h.completeAnswer = null;
    expect(await completeCampaignAction(ID)).toMatchObject({ ok: false, error: expect.stringMatching(/changed since the page loaded/) });
    expect(h.audits).toEqual([]);
  });
});

describe("a completed campaign takes no wave and no keep sending", () => {
  it("plans no wave", async () => {
    h.campaign = campaign({ completedAt: "2026-12-21T06:00:00Z" });
    expect(await planCampaignWave(ID, { size: 10 }, true)).toMatchObject({ ok: false, error: expect.stringMatching(/completed: it sends no more/) });
    expect(h.planned).toBe(0);
  });

  it("turns nothing on", async () => {
    h.campaign = campaign({ completedAt: "2026-12-21T06:00:00Z", keepSending: KEEP_SENDING_OFF });
    for (const change of [{ on: true, dailyCap: 20 }, { paused: false }, { holdout: true }, { dailyCap: 5 }] as const) {
      expect(await changeKeepSending(ID, change)).toMatchObject({ ok: false, error: expect.stringMatching(/completed/) });
    }
    expect(h.keepSendingSaved).toBe(0);
  });
});
