import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AftercareFakeDb } from "@/lib/aftercare/__tests__/fake-db";

const h = vi.hoisted(() => ({
  db: {} as AftercareFakeDb,
  staff: false,
  user: null as { id: string } | null,
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeAftercareDb: fake } = await import("@/lib/aftercare/__tests__/fake-db");
  return { supabaseAdmin: () => fake(h.db) };
});
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse: R } = await import("next/server");
  return { requireAnyAdmin: async () => (h.staff ? null : R.json({ error: "Unauthorized" }, { status: 401 })) };
});
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => h.user }));

const { loadResumeDraft } = await import("@/lib/results/resume-draft");

const ID = "3f2b8c1e-7d4a-4e9b-a1c2-5d6e7f8a9b0c";
const TOKEN = "7d7d7d7d-0000-4000-8000-000000000050";
const MUM = "22222222-2222-4222-8222-222222222222";
const GRACE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MUM_ACCOUNT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const draft = () => h.db.mp_config_responses[0]!;
const emailOnContinue = async () => (await loadResumeDraft(ID, TOKEN))?.email;

beforeEach(() => {
  h.staff = false;
  h.user = null;
  h.db = {
    mp_config_responses: [
      {
        id: ID,
        status: null,
        source: "online_customization",
        product_type: "pillow",
        data: { name: "Wei Ling", gender: "female", configurator: "basic", notes: "x" },
        customer_id: null,
        customer_email: "wei@example.com",
        access_token: TOKEN,
      },
    ],
    customers: [
      { id: GRACE, email: "grace@example.com", auth_user_id: "u-grace" },
      { id: MUM_ACCOUNT, email: "mum@example.com", auth_user_id: "u-mum" },
    ],
  };
});

describe("loadResumeDraft", () => {
  it("reopens the Draft for its token, with its answers, email and configurator", async () => {
    await expect(loadResumeDraft(ID, TOKEN)).resolves.toEqual({
      id: ID,
      token: TOKEN,
      answers: { name: "Wei Ling", gender: "female" },
      email: "wei@example.com",
      configurator: "basic",
    });
  });

  it("leaves Staff's answer out, so the configurator never sends it back", async () => {
    draft().data = { name: "Mum", pillowFor: "other", sleeperId: MUM, pillowForBy: "staff" };
    expect((await loadResumeDraft(ID, TOKEN))?.answers).toEqual({ name: "Mum" });
  });

  it("still hands back the customer's own answer", async () => {
    draft().data = { name: "Mum", pillowFor: "other", sleeperId: MUM };
    expect((await loadResumeDraft(ID, TOKEN))?.answers).toEqual({ name: "Mum", pillowFor: "other", sleeperId: MUM });
  });

  it("refuses a wrong or missing token", async () => {
    await expect(loadResumeDraft(ID, "9b8a7f6e-0000-4b3a-8f2e-1d0c9b8a7f6e")).resolves.toBeNull();
    await expect(loadResumeDraft(ID, undefined)).resolves.toBeNull();
  });

  it("refuses an id that is not one", async () => {
    await expect(loadResumeDraft("not-a-uuid", TOKEN)).resolves.toBeNull();
    await expect(loadResumeDraft(undefined, TOKEN)).resolves.toBeNull();
  });

  it("refuses a Draft that no longer is one, an Mbolster and an Assisted customisation", async () => {
    const stored = { ...draft() };
    for (const over of [{ status: "held" }, { status: "assigned" }, { product_type: "bolster" }, { source: "staff_assisted" }]) {
      h.db.mp_config_responses = [{ ...stored, ...over }];
      await expect(loadResumeDraft(ID, TOKEN)).resolves.toBeNull();
    }
  });

  it("refuses a Draft that does not exist", async () => {
    h.db.mp_config_responses = [];
    await expect(loadResumeDraft(ID, TOKEN)).resolves.toBeNull();
  });
});

describe("loadResumeDraft: the email box on a Draft Staff linked to another account (owner, 2026-12-18)", () => {
  const linkedToGrace = (over: Record<string, unknown> = {}) =>
    Object.assign(draft(), {
      customer_id: GRACE,
      customer_email: "grace@example.com",
      data: { name: "Mum", linkedEmail: "grace@example.com" },
      ...over,
    });

  it("starts empty for whoever holds the link when the link gave the Draft the account's email", async () => {
    linkedToGrace();
    expect(await emailOnContinue()).toBe("");
  });

  it("matches the mark whatever its case and spaces", async () => {
    linkedToGrace({ customer_email: " Grace@Example.com", data: { name: "Mum", linkedEmail: "grace@example.com " } });
    expect(await emailOnContinue()).toBe("");
  });

  it("starts empty for someone signed in to another account", async () => {
    linkedToGrace();
    h.user = { id: "u-mum" };
    expect(await emailOnContinue()).toBe("");
  });

  it("fills in the email for the account holder signed in, and for Staff", async () => {
    linkedToGrace();
    h.user = { id: "u-grace" };
    expect(await emailOnContinue()).toBe("grace@example.com");
    h.user = null;
    h.staff = true;
    expect(await emailOnContinue()).toBe("grace@example.com");
  });

  it("keeps a Draft's own email when it is linked to its own account and carries no mark", async () => {
    linkedToGrace({ data: { name: "Grace" } });
    expect(await emailOnContinue()).toBe("grace@example.com");
  });

  it("keeps the person's own email once they took the Draft back, even with an old mark left", async () => {
    linkedToGrace({ customer_id: null, customer_email: "mum@example.com" });
    expect(await emailOnContinue()).toBe("mum@example.com");
  });
});
