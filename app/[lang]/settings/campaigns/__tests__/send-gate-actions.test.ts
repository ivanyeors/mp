import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign, CampaignDraftInput } from "@/lib/email-campaigns/rules";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { KEEP_SENDING_OFF } from "@/lib/email-campaigns/keep-sending";

const ID = "5a1d3c2e-7b4f-4e6a-9c8d-0f1e2d3c4b5a";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  campaign: null as unknown as Campaign,
  writes: [] as string[],
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: vi.fn() }));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("@/lib/email-campaigns/images", () => ({ readCampaignImages: vi.fn(async () => ({ images: {}, failed: [] })), campaignImageFieldErrors: vi.fn(() => ({})) }));
vi.mock("@/lib/email-campaigns/audience-refusal", () => ({ audienceRefusal: vi.fn(async () => null) }));
vi.mock("@/lib/media-assets", () => ({ touchLastUsed: vi.fn(async () => undefined) }));
vi.mock("@/lib/email-campaigns/sender", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email-campaigns/sender")>()),
  planWave: vi.fn(async () => {
    h.writes.push("planWave");
    throw new Error("not under test");
  }),
  sendCampaignBatch: vi.fn(async () => {
    h.writes.push("sendCampaignBatch");
    throw new Error("not under test");
  }),
}));
vi.mock("@/lib/email-campaigns/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email-campaigns/store")>()),
  getCampaign: vi.fn(async () => h.campaign),
  updateCampaign: vi.fn(async () => void h.writes.push("updateCampaign")),
  completeCampaign: vi.fn(async () => {
    h.writes.push("completeCampaign");
    return "2026-12-21T06:00:00.000Z";
  }),
  freezeDueResults: vi.fn(async () => 0),
  getCampaignStats: vi.fn(async () => ({ handed: 240, resultsFinalAt: null })),
  saveKeepSending: vi.fn(async () => {
    h.writes.push("saveKeepSending");
    return KEEP_SENDING_OFF;
  }),
  archiveCampaign: vi.fn(async () => void h.writes.push("archiveCampaign")),
}));

const actions = await import("../actions");
const { campaignFromRow } = await import("@/lib/email-campaigns/rules");

const started = campaignFromRow({
  id: ID,
  name: "We've Moved!",
  subject: "We've moved",
  preheader: null,
  body: null,
  content: {
    v: 1,
    blocks: [
      { id: "title", text: "A New Home for Better Sleep!", type: "heading", level: 2 },
      { id: "words", type: "text", paragraphs: [{ kind: "p", runs: [{ text: "Find us at our new studio." }] }] },
    ],
    fallbacks: {},
  },
  greeting: true,
  button_label: null,
  button_target: null,
  button_url: null,
  audience: "subscribed",
  segment_id: null,
  exclude_segment_ids: [],
  include_unengaged: false,
  created_at: "2026-11-23T08:21:50Z",
  updated_at: "2026-11-23T14:04:48Z",
  locked_at: "2026-11-24T03:00:00Z",
  archived_at: null,
})!;

const renamed = (c: Campaign): CampaignDraftInput =>
  JSON.parse(
    JSON.stringify({
      name: "We've Moved! (December)",
      subject: c.subject,
      preheader: c.preheader ?? "",
      body: "",
      content: c.content,
      greeting: c.greeting,
      audience: c.audience,
      segmentId: null,
      excludeSegmentIds: c.excludeSegmentIds,
      includeUnengaged: c.includeUnengaged,
      button: null,
    }),
  );

const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({ id, email: `${id}@x.test`, role_id: roleId, is_active: true, auth_user_id: `auth-${id}` });
const role = (id: string, permissions: string[]) => ({ id, key: id, name: id, is_system: false, grants_all: false, permissions });

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.writes = [];
  h.campaign = { ...started, keepSending: { ...KEEP_SENDING_OFF, on: true, dailyCap: 20 } };
  h.db = {
    admin_roles: [
      role("r-view", ["campaigns"]),
      role("r-edit", ["campaigns", "campaigns-edit"]),
      role("r-send", ["campaigns", "campaigns-edit", "campaigns-send"]),
    ],
    admin_users: [member("viewer", "r-view"), member("writer", "r-edit"), member("sender", "r-send")],
  };
});

const SENDS: [string, () => Promise<unknown>][] = [
  ["plan a wave", () => actions.planCampaignWave(ID, { size: 10, retryFailed: false, resume: false })],
  ["send a batch", () => actions.sendCampaignBatchAction(ID, { wave: "w2", size: 10, retryFailed: false, resume: false } as never)],
  ["complete it", () => actions.completeCampaignAction(ID)],
  ["change Keep sending", () => actions.changeKeepSending(ID, { paused: true })],
];

describe("Email campaigns: drafting takes campaigns-edit, sending takes campaigns-send", () => {
  it("campaigns-edit without campaigns-send saves a draft", async () => {
    signIn("writer");
    expect(await actions.saveCampaign(ID, renamed(started))).toEqual({ ok: true, id: ID });
    expect(h.writes).toEqual(["updateCampaign"]);
  });

  it.each(SENDS)("campaigns-edit without campaigns-send is refused to %s, and nothing is sent or changed", async (_what, send) => {
    signIn("writer");
    await expect(send()).rejects.toThrow("You don't have permission to change this");
    expect(h.writes).toEqual([]);
  });

  it("campaigns alone is refused a save, and nothing changes", async () => {
    signIn("viewer");
    await expect(actions.saveCampaign(ID, renamed(started))).rejects.toThrow("You don't have permission to change this");
    expect(h.writes).toEqual([]);
  });

  it("campaigns-edit without campaigns-send is refused archiving a started campaign, which would stop its sending", async () => {
    signIn("writer");
    await expect(actions.archiveCampaignAction(ID)).rejects.toThrow("You don't have permission to change this");
    expect(h.writes).toEqual([]);
  });

  it.each([
    ["a draft", { lockedAt: null, completedAt: null }],
    ["a completed campaign", { completedAt: "2026-12-01T00:00:00Z" }],
  ])("campaigns-edit without campaigns-send archives %s", async (_what, state) => {
    signIn("writer");
    h.campaign = { ...h.campaign, ...state };
    expect(await actions.archiveCampaignAction(ID)).toEqual({ ok: true });
    expect(h.writes).toEqual(["archiveCampaign"]);
  });

  it("campaigns-send archives a started campaign", async () => {
    signIn("sender");
    expect(await actions.archiveCampaignAction(ID)).toEqual({ ok: true });
    expect(h.writes).toEqual(["archiveCampaign"]);
  });

  it("campaigns-send gets past the gate to complete and to change Keep sending", async () => {
    signIn("sender");
    expect(await actions.completeCampaignAction(ID)).toMatchObject({ ok: true });
    expect(await actions.changeKeepSending(ID, { paused: true })).toMatchObject({ ok: true });
    expect(h.writes).toEqual(["completeCampaign", "saveKeepSending"]);
  });
});
