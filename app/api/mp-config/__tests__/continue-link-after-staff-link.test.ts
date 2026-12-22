import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AftercareFakeDb } from "@/lib/aftercare/__tests__/fake-db";

type StaffCtx = { userId: string; email: string; permissions: Set<string> };

const h = vi.hoisted(() => ({
  db: {} as AftercareFakeDb,
  staff: null as StaffCtx | null,
  user: null as { id: string } | null,
  columnsRead: [] as string[],
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeAftercareDb: fake } = await import("@/lib/aftercare/__tests__/fake-db");
  const { setMarketingEmailRpc: rpc } = await import("@/lib/marketing-consent/__tests__/fake-consent");
  return {
    supabaseAdmin: () => {
      const client = fake(h.db, { set_marketing_email: rpc });
      const from = client.from.bind(client);
      return Object.assign(client, {
        from: (table: string) => {
          const q = from(table);
          const select = q.select;
          q.select = (cols?: string) => (h.columnsRead.push(`${table}: ${cols ?? "*"}`), select(cols));
          return q;
        },
      });
    },
  };
});
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse: R } = await import("next/server");
  return {
    requireAdminContext: async (key: string) => {
      if (!h.staff) throw R.json({ error: "Unauthorized" }, { status: 401 });
      if (!h.staff.permissions.has(key)) throw R.json({ error: "You don't have permission to change this" }, { status: 403 });
      return h.staff;
    },
    requireAnyAdmin: async () => (h.staff ? null : R.json({ error: "Unauthorized" }, { status: 401 })),
    requireAdmin: async () => (h.staff ? null : R.json({ error: "Unauthorized" }, { status: 401 })),
    getAdminContext: async () => h.staff,
  };
});
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => h.user }));
vi.mock("@/lib/config-upload", () => ({ listConfigUploads: async () => [] }));
vi.mock("@/lib/customer-pillow/own", () => ({ loadSignedInCustomer: async () => null }));
vi.mock("@/lib/rate-limit", () => ({ clientIp: () => "127.0.0.1", rateLimitExceeded: async () => false }));
vi.mock("@/lib/discovery-source", () => ({
  getDiscoverySourceCatalog: async () => [],
  validateDiscoverySource: () => null,
  normalizeDiscoverySourceOther: () => null,
}));
vi.mock("@/lib/crm/customisation-customer", async (orig) => ({
  ...(await orig<typeof import("@/lib/crm/customisation-customer")>()),
  customerForCustomisation: vi.fn(),
}));
vi.mock("@/lib/analytics/journey/stitch-server", () => ({ stitchShopperVisitor: vi.fn() }));

const { POST: linkCustomer } = await import("@/app/api/results/[id]/customer/route");
const { POST: saveConfigurator } = await import("@/app/api/mp-config/responses/route");
const { loadResumeDraft } = await import("@/lib/results/resume-draft");
const { loadResumeFinish } = await import("@/lib/results/resume-finish");
const { GET: statusPage } = await import("@/app/api/results/[id]/route");
const { PILLOW_FOR_KEYS } = await import("@/lib/customer-pillow/pillow-for");

const RID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN = "7d7d7d7d-0000-4000-8000-000000000050";
const GRACE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MUM = "22222222-2222-4222-8222-222222222222";
const STAFF: StaffCtx = {
  userId: "u-1",
  email: "staff@x.test",
  permissions: new Set(["results", "results-edit", "customers", "customers-edit", "customer-fittings"]),
};

const ANSWERS = {
  name: "Mum",
  gender: "female",
  ageGroup: "60+",
  bloodPressureLevel: "normal",
  earDiscomfortSideSleep: "no",
  bedFirmness: "medium",
  acidReflux: "no",
  shoulderLength: "40",
  neckToBack: "10",
  headToBack: "20",
  neckLength: "8",
};

const row = () => h.db.mp_config_responses[0]!;

const statusEmail = async () => {
  const res = await statusPage(new Request(`https://x.test/api/results/${RID}?token=${TOKEN}`), {
    params: Promise.resolve({ id: RID }),
  });
  expect(res.status).toBe(200);
  const { result } = (await res.json()) as { result: Record<string, unknown> };
  expect(result).not.toHaveProperty("data");
  return result.customer_email;
};

const linkToGraceForMum = () =>
  linkCustomer(
    new Request(`https://x.test/api/results/${RID}/customer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "link", customerId: GRACE, marketingEmail: false, pillowFor: { sleeperId: MUM } }),
    }),
    { params: Promise.resolve({ id: RID }) },
  );

const save = (body: Record<string, unknown>) =>
  saveConfigurator(
    new Request("https://x.test/api/mp-config/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: RID, token: TOKEN, ...body }),
    }),
  );

const saveWithoutPurchasing = (data: Record<string, unknown>, email: string) =>
  save({
    data: { ...data, notes: "" },
    persistContact: true,
    marketingEmail: true,
    email,
    phone: "+65 9123 4567",
    discoverySource: "instagram",
  });

const firstEmail = (data: Record<string, unknown>, email: string) =>
  save({ data, draftEmail: email, marketingEmail: true, configurator: "full" });

beforeEach(() => {
  h.staff = null;
  h.user = null;
  h.columnsRead = [];
  h.db = {
    customers: [
      {
        id: GRACE,
        auth_user_id: "u-grace",
        email: "grace@x.test",
        first_name: "Grace",
        phone: "+6591110000",
        marketing_email: "not_subscribed",
        marketing_email_source: null,
      },
    ],
    customer_consent_events: [],
    customer_sleepers: [{ id: MUM, customer_id: GRACE, name: "Mum", created_by: "customer" }],
    admin_audit_log: [],
    mp_config_responses: [
      {
        id: RID,
        status: null,
        source: "online_customization",
        product_type: "pillow",
        access_token: TOKEN,
        customer_id: null,
        customer_email: "mum@x.test",
        customer_phone: null,
        data: { ...ANSWERS, configurator: "full" },
        updated_at: "2026-12-10T02:00:00.000Z",
      },
    ],
  };
});

describe("Mum's Draft, linked by Staff to Grace's account, then reopened from Mum's Continue link (owner, 2026-12-18)", () => {
  it.each([
    ["Save without purchasing", saveWithoutPurchasing, "+6591234567"],
    ["the first question's email", firstEmail, null],
  ])(
    "opens with an empty email box, and %s with her own email takes the Draft back, without Grace's phone",
    async (_how, saveWithEmail, phoneAfter) => {
      h.staff = STAFF;
      expect((await linkToGraceForMum()).status).toBe(200);
      expect(row()).toMatchObject({
        customer_id: GRACE,
        customer_email: "grace@x.test",
        customer_phone: "+6591110000",
        access_token: TOKEN,
        data: { pillowFor: "other", sleeperId: MUM, pillowForBy: "staff", linkedPhone: "+6591110000" },
      });

      h.staff = null;
      const reopened = await loadResumeDraft(RID, TOKEN);
      expect(reopened).toMatchObject({ id: RID, token: TOKEN, email: "", answers: ANSWERS });
      expect(reopened!.answers).not.toHaveProperty("pillowFor");
      expect(reopened!.answers).not.toHaveProperty("linkedEmail");
      expect(await statusEmail()).toBeNull();

      const res = await saveWithEmail({ ...reopened!.answers }, "mum@x.test");
      expect(res.status).toBe(200);
      expect(row()).toMatchObject({ customer_id: null, customer_email: "mum@x.test", data: ANSWERS });
      expect(row().customer_phone).toBe(phoneAfter);
      for (const key of [...PILLOW_FOR_KEYS, "linkedEmail", "linkedPhone"]) expect(row().data).not.toHaveProperty(key);

      expect((await loadResumeDraft(RID, TOKEN))?.email).toBe("mum@x.test");
      expect(await statusEmail()).toBe("mum@x.test");
    },
  );

  it("typing the account's email instead leaves the Draft on the account, and the box stays empty", async () => {
    h.staff = STAFF;
    await linkToGraceForMum();

    h.staff = null;
    const reopened = await loadResumeDraft(RID, TOKEN);
    expect((await saveWithoutPurchasing({ ...reopened!.answers }, "Grace@x.test")).status).toBe(200);
    expect(row()).toMatchObject({
      customer_id: GRACE,
      data: { pillowFor: "other", sleeperId: MUM, pillowForBy: "staff", linkedEmail: "grace@x.test" },
    });
    expect((await loadResumeDraft(RID, TOKEN))?.email).toBe("");
    expect(await statusEmail()).toBeNull();
  });

  it("a Draft already Grace's own keeps pre-filling her email after Staff link it to her", async () => {
    Object.assign(row(), { customer_email: "grace@x.test" });
    h.staff = STAFF;
    expect((await linkToGraceForMum()).status).toBe(200);

    h.staff = null;
    expect(row().data).not.toHaveProperty("linkedEmail");
    expect((await loadResumeDraft(RID, TOKEN))?.email).toBe("grace@x.test");
    expect(await statusEmail()).toBe("grace@x.test");
  });

  it("the account holder signed in, and Staff, still see the account's email on the linked Draft", async () => {
    h.staff = STAFF;
    await linkToGraceForMum();

    h.staff = null;
    h.user = { id: "u-grace" };
    expect((await loadResumeDraft(RID, TOKEN))?.email).toBe("grace@x.test");
    expect(await statusEmail()).toBe("grace@x.test");

    h.user = null;
    h.staff = STAFF;
    expect((await loadResumeDraft(RID, TOKEN))?.email).toBe("grace@x.test");
    expect(await statusEmail()).toBe("grace@x.test");
  });

  it("the account's phone the link filled in is not sent over the token on the finish link", async () => {
    h.staff = STAFF;
    expect((await linkToGraceForMum()).status).toBe(200);
    expect(row()).toMatchObject({ customer_phone: "+6591110000" });
    Object.assign(row(), {
      status: "assigned",
      source: "staff_assisted",
      shipping_address: null,
      assigned_size: "M",
      assigned_tier: "premium",
      addon_lines: [],
    });
    Object.assign(h.db, { result_filling_placements: [], items: [] });

    h.staff = null;
    const finish = await loadResumeFinish(RID, TOKEN);
    expect(finish).toMatchObject({ id: RID, email: "", phone: "" });
    expect(JSON.stringify(finish)).not.toMatch(/grace@x\.test|6591110000/);

    h.user = { id: "u-grace" };
    expect(await loadResumeFinish(RID, TOKEN)).toMatchObject({ email: "grace@x.test", phone: "+6591110000" });
  });

  it("a held pair linked in one request shows neither build's account email over the token, and reads no phone", async () => {
    const BOLSTER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    Object.assign(row(), { paired_build_id: RID });
    h.db.mp_config_responses.push({
      ...row(),
      id: BOLSTER,
      product_type: "bolster",
      data: { name: "Mum", configurator: "full" },
    });
    h.staff = STAFF;
    expect((await linkToGraceForMum()).status).toBe(200);
    for (const build of h.db.mp_config_responses) {
      expect(build).toMatchObject({ customer_email: "grace@x.test", data: { linkedEmail: "grace@x.test" } });
      Object.assign(build, { status: "held" });
    }

    const pairOverTheToken = async () => {
      const res = await statusPage(new Request(`https://x.test/api/results/${BOLSTER}?token=${TOKEN}`), {
        params: Promise.resolve({ id: BOLSTER }),
      });
      expect(res.status).toBe(200);
      const { result } = (await res.json()) as {
        result: { customer_email: unknown; paired: { partner: Record<string, unknown> } };
      };
      expect(result.paired.partner).not.toHaveProperty("data");
      return [result.customer_email, result.paired.partner.customer_email];
    };

    h.staff = null;
    h.columnsRead = [];
    expect(await pairOverTheToken()).toEqual([null, null]);
    const resultReads = h.columnsRead.filter((read) => read.startsWith("mp_config_responses:"));
    expect(resultReads.length).toBeGreaterThanOrEqual(2);
    for (const read of resultReads) expect(read).not.toMatch(/customer_phone|\*/);
    h.user = { id: "u-grace" };
    expect(await pairOverTheToken()).toEqual(["grace@x.test", "grace@x.test"]);
  });

  it("once held it stays with the account: the Continue link no longer opens it, and no save takes it back", async () => {
    h.staff = STAFF;
    await linkToGraceForMum();
    Object.assign(row(), { status: "held" });

    h.staff = null;
    expect(await loadResumeDraft(RID, TOKEN)).toBeNull();
    expect(await statusEmail()).toBeNull();
    h.user = { id: "u-grace" };
    expect(await statusEmail()).toBe("grace@x.test");
    h.user = null;
    const fromTheLink = await saveWithoutPurchasing(ANSWERS, "mum@x.test");
    expect(fromTheLink.status).toBe(403);
    expect(row()).toMatchObject({ status: "held", customer_id: GRACE, customer_email: "grace@x.test" });

    h.staff = STAFF;
    expect(await statusEmail()).toBe("grace@x.test");
    expect((await saveWithoutPurchasing(ANSWERS, "mum@x.test")).status).toBe(200);
    expect(row()).toMatchObject({ status: "held", customer_id: GRACE });
  });
});
