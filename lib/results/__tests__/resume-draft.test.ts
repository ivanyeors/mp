import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AftercareFakeDb } from "@/lib/aftercare/__tests__/fake-db";

const h = vi.hoisted(() => ({ db: {} as AftercareFakeDb, auditUnreadable: false }));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeAftercareDb: fake } = await import("@/lib/aftercare/__tests__/fake-db");
  const unreadable: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === "then"
          ? (resolve: (v: unknown) => unknown) => resolve({ data: null, error: { message: "database down" } })
          : () => unreadable,
    },
  );
  return {
    supabaseAdmin: () => {
      const client = fake(h.db);
      return {
        ...client,
        from: (table: string) => (table === "admin_audit_log" && h.auditUnreadable ? unreadable : client.from(table)),
      };
    },
  };
});

const { loadResumeDraft } = await import("@/lib/results/resume-draft");

const ID = "3f2b8c1e-7d4a-4e9b-a1c2-5d6e7f8a9b0c";
const OTHER = "4a3c9d2f-8e5b-4f0c-b2d3-6e7f8a9b0c1d";
const TOKEN = "7d7d7d7d-0000-4000-8000-000000000050";
const MUM = "22222222-2222-4222-8222-222222222222";
const GRACE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const draft = () => h.db.mp_config_responses[0]!;
const link = (before: string | null, after: string | undefined, over: Record<string, unknown> = {}) => ({
  action: "result.customer_link",
  entity_type: "result",
  entity_id: ID,
  before: { customer_id: null, customer_email: before, customer_phone: null },
  after: { customer_id: GRACE, ...(after === undefined ? {} : { customer_email: after }) },
  ...over,
});
const emailOnContinue = async () => (await loadResumeDraft(ID, TOKEN))?.email;

beforeEach(() => {
  h.auditUnreadable = false;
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
    admin_audit_log: [],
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
  const linkedToGrace = () => Object.assign(draft(), { customer_id: GRACE, customer_email: "grace@example.com" });

  it("starts empty when the link put the account's email over the Draft's own", async () => {
    linkedToGrace();
    h.db.admin_audit_log = [link("mum@example.com", "grace@example.com")];
    expect(await emailOnContinue()).toBe("");
  });

  it("starts empty when the link gave a Draft with no email the account's", async () => {
    linkedToGrace();
    h.db.admin_audit_log = [link(null, "grace@example.com")];
    expect(await emailOnContinue()).toBe("");
  });

  it("stays empty when Staff link the same account again", async () => {
    linkedToGrace();
    h.db.admin_audit_log = [link("mum@example.com", "grace@example.com"), link("grace@example.com", "grace@example.com")];
    expect(await emailOnContinue()).toBe("");
  });

  it("matches the link's email whatever its case and spaces", async () => {
    Object.assign(draft(), { customer_id: GRACE, customer_email: " Grace@Example.com" });
    h.db.admin_audit_log = [link("mum@example.com", "grace@example.com ")];
    expect(await emailOnContinue()).toBe("");
  });

  it("starts empty when the link history cannot be read", async () => {
    linkedToGrace();
    h.auditUnreadable = true;
    expect(await emailOnContinue()).toBe("");
  });

  it("keeps a Draft's own email when the link left it as it was", async () => {
    linkedToGrace();
    h.db.admin_audit_log = [link("grace@example.com", "grace@example.com")];
    expect(await emailOnContinue()).toBe("grace@example.com");
  });

  it("keeps a Draft's own email when the link did not touch the email", async () => {
    linkedToGrace();
    h.db.admin_audit_log = [link("grace@example.com", undefined)];
    expect(await emailOnContinue()).toBe("grace@example.com");
  });

  it("keeps the person's own email once they took the Draft back", async () => {
    Object.assign(draft(), { customer_id: null, customer_email: "mum@example.com" });
    h.db.admin_audit_log = [link("mum@example.com", "grace@example.com")];
    expect(await emailOnContinue()).toBe("mum@example.com");
  });

  it("reads only this Result's links", async () => {
    h.db.admin_audit_log = [
      link("mum@example.com", "wei@example.com", { entity_id: OTHER }),
      link("mum@example.com", "wei@example.com", { action: "result.cancel" }),
      link("mum@example.com", "wei@example.com", { entity_type: "mp_config_response" }),
    ];
    expect(await emailOnContinue()).toBe("wei@example.com");
  });
});
