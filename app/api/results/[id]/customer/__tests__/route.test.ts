import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AftercareFakeDb } from "@/lib/aftercare/__tests__/fake-db";

const h = vi.hoisted(() => ({
  db: {} as AftercareFakeDb,
  failingUpdates: new Set<number>(),
  updates: 0,
  patches: [] as Record<string, unknown>[],
  ctx: null as null | { userId: string; email: string; permissions: Set<string> },
  audit: vi.fn(),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeAftercareDb: fake } = await import("@/lib/aftercare/__tests__/fake-db");
  const { setMarketingEmailRpc: rpc } = await import("@/lib/marketing-consent/__tests__/fake-consent");
  const failing: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === "then"
          ? (resolve: (v: unknown) => unknown) => resolve({ data: null, error: { message: "database down" } })
          : () => failing,
    },
  );
  return {
    supabaseAdmin: () => {
      const client = fake(h.db, { set_marketing_email: rpc });
      const from = client.from.bind(client);
      return {
        ...client,
        from: (table: string) => {
          const q = from(table);
          if (table !== "mp_config_responses") return q;
          const update = q.update;
          q.update = (patch: Record<string, unknown>) => {
            h.updates += 1;
            h.patches.push(patch);
            return h.failingUpdates.has(h.updates) ? (failing as typeof q) : update(patch);
          };
          return q;
        },
      };
    },
  };
});
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse: R } = await import("next/server");
  return {
    requireAdminContext: async (key: string) => {
      if (!h.ctx) throw R.json({ error: "Unauthorized" }, { status: 401 });
      if (!h.ctx.permissions.has(key)) throw R.json({ error: "You don't have permission to change this" }, { status: 403 });
      return h.ctx;
    },
  };
});
vi.mock("@/lib/auth/audit", () => ({
  recordAdminAction: h.audit,
  adminActionRecorded: async (input: unknown) => (await h.audit(input), true),
}));
vi.mock("@/lib/ecommerce/customers", () => ({
  findCustomerByEmail: async (email: string) => h.db.customers.find((c) => c.email === email.toLowerCase().trim()) ?? null,
  findOrCreateCustomer: async (email: string, extra: Record<string, unknown>) => {
    const found = h.db.customers.find((c) => c.email === email);
    if (found) return found;
    const row = { id: `c-${h.db.customers.length + 1}`, email, phone: null, marketing_email: "not_subscribed", ...extra };
    h.db.customers.push(row);
    return row;
  },
}));

const { POST } = await import("@/app/api/results/[id]/customer/route");

const RID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BOUGHT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const LEFT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ANA = "11111111-1111-4111-8111-111111111111";
const STRANGER = "33333333-3333-4333-8333-333333333333";
const SAVED_AT = "2026-12-10T02:00:00.000Z";

const post = (body: Record<string, unknown>, id = RID) =>
  POST(
    new Request(`https://x.test/api/results/${id}/customer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

const result = () => h.db.mp_config_responses[0]!;
const customer = (email: string) => h.db.customers.find((c) => c.email === email);

function seed(row: Record<string, unknown> = {}) {
  h.db.mp_config_responses = [
    {
      id: RID,
      status: null,
      customer_id: null,
      customer_email: null,
      customer_phone: null,
      data: { name: "Anna Ow" },
      updated_at: SAVED_AT,
      ...row,
    },
  ];
}

beforeEach(() => {
  h.audit.mockReset();
  h.failingUpdates = new Set();
  h.updates = 0;
  h.patches = [];
  h.ctx = {
    userId: "u-1",
    email: "staff@x.test",
    permissions: new Set(["results", "results-edit", "customers", "customers-edit", "customer-fittings"]),
  };
  h.db = {
    customers: [
      { id: BOUGHT, email: "jorge@x.test", first_name: "Jorge", phone: null, marketing_email: "not_subscribed", marketing_email_source: null },
      { id: LEFT, email: "left@x.test", first_name: "Lee", phone: "+6590000000", marketing_email: "unsubscribed", marketing_email_source: "unsubscribe_link" },
    ],
    customer_consent_events: [],
    customer_sleepers: [
      { id: ANA, customer_id: BOUGHT, name: "Ana", created_by: "customer" },
      { id: STRANGER, customer_id: LEFT, name: "Stranger", created_by: "customer" },
    ],
    mp_config_responses: [],
  };
  seed();
});

describe("POST /api/results/[id]/customer — who may", () => {
  it("needs customers-edit and results-edit", async () => {
    h.ctx!.permissions = new Set(["results", "results-edit", "customers"]);
    const refused = await post({ mode: "link", customerId: BOUGHT, marketingEmail: true });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "You don't have permission to change this" });
    h.ctx!.permissions = new Set(["customers", "customers-edit"]);
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: true })).status).toBe(403);
    h.ctx!.permissions = new Set(["results", "customers", "customers-edit"]);
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: true })).status).toBe(403);
    h.ctx = null;
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: true })).status).toBe(401);
    expect(result().customer_id).toBeNull();
  });
});

describe("POST /api/results/[id]/customer — link to an existing Customer", () => {
  it("a Result with no email takes the Customer and their email, and keeps their name", async () => {
    const res = await post({ mode: "link", customerId: BOUGHT, phone: "9123 4567", marketingEmail: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      customerId: BOUGHT,
      created: false,
      email: "jorge@x.test",
      marketingEmail: "not_subscribed",
      resultIds: [RID],
      notice: null,
    });
    expect(result()).toMatchObject({ customer_id: BOUGHT, customer_email: "jorge@x.test", customer_phone: "+6591234567" });
    expect(customer("jorge@x.test")).toMatchObject({ first_name: "Jorge", phone: "+6591234567" });
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "result.customer_link", entityId: RID }));
  });

  it("never replaces a Customer's own mobile; the Result keeps the one Staff typed", async () => {
    await post({ mode: "link", customerId: LEFT, phone: "91234567", marketingEmail: false });
    expect(customer("left@x.test")!.phone).toBe("+6590000000");
    expect(result().customer_phone).toBe("+6591234567");
  });

  it("with no mobile typed, the Result takes the Customer's", async () => {
    await post({ mode: "link", customerId: LEFT, marketingEmail: false });
    expect(result().customer_phone).toBe("+6590000000");
  });

  it("the box, ticked by default on the panel, subscribes someone nobody has asked, as customisation", async () => {
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: true });
    expect(customer("jorge@x.test")).toMatchObject({ marketing_email: "subscribed", marketing_email_source: "customisation" });
    expect(await res.json()).toMatchObject({ email: "jorge@x.test", marketingEmail: "subscribed" });
  });

  it("never re-subscribes someone who unsubscribed, and says so to the caller", async () => {
    const res = await post({ mode: "link", customerId: LEFT, marketingEmail: true });
    expect(customer("left@x.test")).toMatchObject({ marketing_email: "unsubscribed", marketing_email_source: "unsubscribe_link" });
    expect(await res.json()).toMatchObject({ email: "left@x.test", marketingEmail: "unsubscribed" });
  });

  it("a Draft whose email Staff typed can be pointed at another Customer", async () => {
    seed({ customer_email: "typo@x.test" });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result().customer_email).toBe("jorge@x.test");
  });

  it("a Dropped guest Draft with its own email goes to the account it is linked to (owner, 2026-12-18)", async () => {
    seed({ customer_email: "guest@x.test", customer_phone: "+6588887777", data: { name: "Ada", configurator: "full" } });
    const res = await post({ mode: "link", customerId: LEFT, marketingEmail: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ customerId: LEFT, email: "left@x.test" });
    expect(result()).toMatchObject({ customer_id: LEFT, customer_email: "left@x.test", customer_phone: "+6588887777" });
  });

  it("a Dropped declined Result with an email goes to the account it is linked to", async () => {
    seed({ status: "declined", source: "online_purchase", payment_intent_id: "pi_1", customer_email: "owner@x.test" });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result()).toMatchObject({ customer_id: BOUGHT, customer_email: "jorge@x.test" });
  });

  it("a live Result's email, on a card hold waiting to be assigned, is never re-pointed", async () => {
    seed({ status: "held", source: "online_purchase", payment_intent_id: "pi_1", customer_email: "owner@x.test" });
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: false });
    expect(res.status).toBe(409);
    expect(result()).toMatchObject({ customer_id: null, customer_email: "owner@x.test" });
  });

  it("an assigned build the customer can still pay for keeps its email", async () => {
    seed({ status: "assigned", source: "staff_assisted", assigned_at: SAVED_AT, customer_email: "owner@x.test" });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(409);
    expect(result().customer_email).toBe("owner@x.test");
  });

  it("a held Result with no email can be linked", async () => {
    seed({ status: "held", source: "manual" });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result()).toMatchObject({ customer_id: BOUGHT, customer_email: "jorge@x.test" });
  });

  it("an unknown Customer is a 404", async () => {
    const res = await post({ mode: "link", customerId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", marketingEmail: true });
    expect(res.status).toBe(404);
  });
});

describe("POST /api/results/[id]/customer — the link marks the email it gave (owner, 2026-12-18)", () => {
  it("marks the account's email in the same write that puts it on the Result", async () => {
    seed({ customer_email: "mum@x.test", data: { name: "Mum" } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result()).toMatchObject({ customer_id: BOUGHT, customer_email: "jorge@x.test", data: { name: "Mum", linkedEmail: "jorge@x.test" } });
    expect(h.patches).toEqual([
      { customer_id: BOUGHT, customer_email: "jorge@x.test", data: { name: "Mum", linkedEmail: "jorge@x.test" } },
    ]);
  });

  it("marks nothing when the Result already carried that email", async () => {
    seed({ customer_id: null, customer_email: " Jorge@x.test ", data: { name: "Jorge" } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result().data).toEqual({ name: "Jorge" });

    seed({ customer_id: BOUGHT, customer_email: "jorge@x.test", data: { name: "Jorge", pillowFor: "self", pillowForBy: "staff" } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result().data).toEqual({ name: "Jorge", pillowFor: "self", pillowForBy: "staff" });
  });

  it("marks the phone it fills in, in the same write, and never a phone the Result already had", async () => {
    seed({ customer_email: "mum@x.test", customer_phone: null, data: { name: "Mum" } });
    expect((await post({ mode: "link", customerId: LEFT, marketingEmail: false })).status).toBe(200);
    expect(h.patches).toEqual([
      {
        customer_id: LEFT,
        customer_email: "left@x.test",
        customer_phone: "+6590000000",
        data: { name: "Mum", linkedEmail: "left@x.test", linkedPhone: "+6590000000" },
      },
    ]);

    h.patches = [];
    seed({ customer_email: "mum@x.test", customer_phone: "+6591234567", data: { name: "Mum" } });
    expect((await post({ mode: "link", customerId: LEFT, marketingEmail: false })).status).toBe(200);
    expect(result()).toMatchObject({ customer_phone: "+6591234567", data: { name: "Mum", linkedEmail: "left@x.test" } });
    expect(result().data).not.toHaveProperty("linkedPhone");
  });

  it("marks nothing on a Result whose email it may not re-point", async () => {
    seed({ status: "held", source: "online_purchase", payment_intent_id: "pi_1", customer_email: "jorge@x.test", data: { name: "Jorge" } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result().data).toEqual({ name: "Jorge" });
  });
});

describe("POST /api/results/[id]/customer — create", () => {
  it("creates a Lead with the Result's name, the email and the mobile", async () => {
    const res = await post({ mode: "create", email: " New@X.test ", phone: "91234567", marketingEmail: true });
    expect(await res.json()).toEqual({
      ok: true,
      customerId: "c-3",
      created: true,
      email: "new@x.test",
      marketingEmail: "subscribed",
      resultIds: [RID],
      notice: null,
    });
    expect(customer("new@x.test")).toMatchObject({
      first_name: "Anna Ow",
      phone: "+6591234567",
      marketing_email: "subscribed",
      marketing_email_source: "customisation",
    });
    expect(result()).toMatchObject({ customer_id: "c-3", customer_email: "new@x.test", customer_phone: "+6591234567" });
  });

  it("an email a Customer already holds links them instead of making a second", async () => {
    const res = await post({ mode: "create", email: "JORGE@x.test", name: "Anna Ow", marketingEmail: false });
    expect(await res.json()).toEqual({
      ok: true,
      customerId: BOUGHT,
      created: false,
      email: "jorge@x.test",
      marketingEmail: "not_subscribed",
      resultIds: [RID],
      notice: null,
    });
    expect(h.db.customers).toHaveLength(2);
    expect(customer("jorge@x.test")!.first_name).toBe("Jorge");
  });

  it("an email is a must", async () => {
    const res = await post({ mode: "create", name: "Anna", marketingEmail: true });
    expect(res.status).toBe(400);
    expect(h.db.customers).toHaveLength(2);
  });

  it("refuses a mobile that is not one", async () => {
    const res = await post({ mode: "create", email: "new@x.test", phone: "12", marketingEmail: true });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ field: "phone" });
  });

  it("a Result whose email has no Customer yet is added as one, keeping its email", async () => {
    seed({ status: "held", customer_email: "owner@x.test" });
    const res = await post({ mode: "create", marketingEmail: false });
    expect(await res.json()).toMatchObject({ ok: true, created: true });
    expect(customer("owner@x.test")).toBeTruthy();
    expect(result()).toMatchObject({ customer_email: "owner@x.test" });
  });

  it("refuses another email for a live held Result before creating anyone", async () => {
    seed({ status: "held", source: "online_purchase", payment_intent_id: "pi_1", customer_email: "owner@x.test" });
    const res = await post({ mode: "create", email: "else@x.test", marketingEmail: true });
    expect(res.status).toBe(409);
    expect(customer("else@x.test")).toBeUndefined();
  });

  it("writes nothing if the Result changed since it was read", async () => {
    const db = h.db;
    const responses = db.mp_config_responses!;
    let reads = 0;
    Object.defineProperty(db, "mp_config_responses", {
      configurable: true,
      get: () => {
        reads += 1;
        if (reads > 1) responses[0]!.status = "held";
        return responses;
      },
      set: () => {},
    });
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: true });
    expect(res.status).toBe(409);
    expect(responses[0]!.customer_email).toBeNull();
  });
});

describe("POST /api/results/[id]/customer — whose pillow it is", () => {
  const sleepersOf = (customerId: string) => (h.db.customer_sleepers ?? []).filter((x) => x.customer_id === customerId);

  it("no answer, as for an account with only its holder, leaves the Result's answers as they were", async () => {
    seed({ data: { name: "Mei Ling", gender: "female" } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result().data).toEqual({ name: "Mei Ling", gender: "female", linkedEmail: "jorge@x.test" });
    expect(sleepersOf(BOUGHT).map((s) => s.name)).toEqual(["Ana"]);
  });

  it("moving the Result to another account drops the answer given for the old one, so it is the new holder's", async () => {
    seed({ customer_id: LEFT, customer_email: "left@x.test", data: { name: "Mei", pillowFor: "other", sleeperId: STRANGER } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result().data).toEqual({ name: "Mei", linkedEmail: "jorge@x.test" });

    seed({ customer_id: null, data: { name: "Mei", pillowFor: "self", pillowForBy: "staff" } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result().data).toEqual({ name: "Mei", linkedEmail: "jorge@x.test" });
  });

  it("a Draft already theirs by email, with no Customer stamped on it, keeps its answer", async () => {
    seed({ customer_id: null, customer_email: " Jorge@x.test ", data: { name: "Ana", pillowFor: "other", sleeperId: ANA } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result()).toMatchObject({ customer_id: BOUGHT, data: { name: "Ana", pillowFor: "other", sleeperId: ANA } });
  });

  it("linking the same account again leaves its answer as it was", async () => {
    seed({ customer_id: BOUGHT, customer_email: "jorge@x.test", data: { name: "Ana", pillowFor: "other", sleeperId: ANA } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
    expect(result().data).toEqual({ name: "Ana", pillowFor: "other", sleeperId: ANA });
  });

  it("records what the Result held before, for an Unlink to put back", async () => {
    seed({
      customer_id: LEFT,
      customer_email: "left@x.test",
      customer_phone: "+6588887777",
      data: { name: "Mei", pillowFor: "other", sleeperId: STRANGER, pillowForBy: "staff" },
    });
    await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { sleeperId: ANA } });
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "result.customer_link",
        entityId: RID,
        before: {
          customer_id: LEFT,
          customer_email: "left@x.test",
          customer_phone: "+6588887777",
          pillowFor: "other",
          sleeperId: STRANGER,
          pillowForBy: "staff",
        },
        after: expect.objectContaining({ customer_id: BOUGHT, pillowFor: "other", sleeperId: ANA, pillowForBy: "staff" }),
      }),
    );
  });

  it("the account holder's own: pillowFor self, keeping every other answer", async () => {
    seed({ data: { name: "Jorge", gender: "male", sleeperId: "stale" } });
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: "self" })).status).toBe(200);
    expect(result().data).toEqual({ name: "Jorge", gender: "male", pillowFor: "self", pillowForBy: "staff", linkedEmail: "jorge@x.test" });
  });

  it("a name already on the account: its id is written into the Result", async () => {
    seed({ data: { name: "Ana", gender: "female" } });
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { sleeperId: ANA } });
    expect(res.status).toBe(200);
    expect(result().data).toEqual({
      name: "Ana",
      gender: "female",
      pillowFor: "other",
      sleeperId: ANA,
      pillowForBy: "staff",
      linkedEmail: "jorge@x.test",
    });
    expect(sleepersOf(BOUGHT)).toHaveLength(1);
  });

  it("someone new is added to the account once, by Staff, and the same name again is the same person", async () => {
    await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { newName: " Mei Ling " } });
    const added = sleepersOf(BOUGHT).find((x) => x.name === "Mei Ling");
    expect(added).toMatchObject({ customer_id: BOUGHT, created_by: "staff" });
    expect(result().data).toMatchObject({ name: "Anna Ow", pillowFor: "other", sleeperId: added!.id, pillowForBy: "staff" });

    await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { newName: "MEI LING" } });
    expect(sleepersOf(BOUGHT).filter((x) => String(x.name).toLowerCase() === "mei ling")).toHaveLength(1);
    expect(result().data).toMatchObject({ sleeperId: added!.id });
  });

  it("a Result already on an account with no Sleepers, for someone not named, gets that name added and moves to them", async () => {
    h.db.customer_sleepers = (h.db.customer_sleepers ?? []).filter((x) => x.customer_id !== BOUGHT);
    seed({ customer_id: BOUGHT, customer_email: "jorge@x.test", data: { name: "Grandma", pillowFor: "other" } });
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { newName: "Grandma" } });
    expect(res.status).toBe(200);
    const added = sleepersOf(BOUGHT);
    expect(added).toMatchObject([{ name: "Grandma", created_by: "staff" }]);
    expect(result()).toMatchObject({
      customer_id: BOUGHT,
      customer_email: "jorge@x.test",
      data: { name: "Grandma", pillowFor: "other", sleeperId: added[0]!.id, pillowForBy: "staff" },
    });
    expect(customer("jorge@x.test")!.marketing_email).toBe("not_subscribed");
  });

  it("refuses another customer's name, and writes nothing", async () => {
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: true, pillowFor: { sleeperId: STRANGER } });
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ field: "pillowFor" });
    expect(result()).toMatchObject({ customer_id: null, customer_email: null, data: { name: "Anna Ow" } });
    expect(customer("jorge@x.test")!.marketing_email).toBe("not_subscribed");
  });

  it("needs customer-fittings to name whose pillow it is", async () => {
    h.ctx!.permissions = new Set(["results", "results-edit", "customers", "customers-edit"]);
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { newName: "Mei" } });
    expect(res.status).toBe(403);
    expect(sleepersOf(BOUGHT)).toHaveLength(1);
    expect((await post({ mode: "link", customerId: BOUGHT, marketingEmail: false })).status).toBe(200);
  });

  it("leaves no new name behind when the Result changed while Staff linked it", async () => {
    const responses = h.db.mp_config_responses!;
    let reads = 0;
    Object.defineProperty(h.db, "mp_config_responses", {
      configurable: true,
      get: () => {
        reads += 1;
        if (reads > 1) responses[0]!.updated_at = "2026-12-18T00:00:00.000Z";
        return responses;
      },
      set: () => {},
    });
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { newName: "Mei" } });
    expect(res.status).toBe(409);
    expect(sleepersOf(BOUGHT).map((x) => x.name)).toEqual(["Ana"]);
    expect(responses[0]!.customer_id).toBeNull();
  });
});

describe("POST /api/results/[id]/customer — a Paired build is linked as one", () => {
  const ANCHOR = "aaaaaaaa-aaaa-4aaa-8aaa-0000000000a1";
  const COMPANION = "aaaaaaaa-aaaa-4aaa-8aaa-0000000000b2";
  const member = (id: string, row: Record<string, unknown> = {}) => ({
    id,
    paired_build_id: ANCHOR,
    status: "declined",
    source: "online_purchase",
    payment_intent_id: "pi_pair",
    customer_id: null,
    customer_email: "guest@x.test",
    customer_phone: null,
    data: { name: "Ada" },
    updated_at: SAVED_AT,
    ...row,
  });
  const rowOf = (id: string) => h.db.mp_config_responses!.find((r) => r.id === id)!;
  const sleepersOf = (customerId: string) => (h.db.customer_sleepers ?? []).filter((x) => x.customer_id === customerId);

  beforeEach(() => {
    h.db.mp_config_responses = [
      member(COMPANION, { product_type: "bolster", payment_intent_id: null, data: { heightCm: "158" } }),
      member(ANCHOR),
    ];
  });

  it("one request links both builds, the Mpillow first, with the same answer", async () => {
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { sleeperId: ANA } }, COMPANION);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ customerId: BOUGHT, email: "jorge@x.test", resultIds: [ANCHOR, COMPANION] });
    for (const id of [ANCHOR, COMPANION]) {
      expect(rowOf(id)).toMatchObject({ customer_id: BOUGHT, customer_email: "jorge@x.test" });
      expect(rowOf(id).data).toMatchObject({ pillowFor: "other", sleeperId: ANA, pillowForBy: "staff", linkedEmail: "jorge@x.test" });
    }
    expect(h.audit.mock.calls.map(([a]) => a.entityId)).toEqual([ANCHOR, COMPANION]);
  });

  it("one build that may not be re-pointed refuses the whole pair, and nothing is written", async () => {
    h.db.mp_config_responses = [
      member(ANCHOR),
      member(COMPANION, { status: "held", payment_intent_id: "pi_live", customer_email: "owner@x.test" }),
    ];
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: true, pillowFor: { newName: "Mei" } }, ANCHOR);
    expect(res.status).toBe(409);
    expect(rowOf(ANCHOR)).toMatchObject({ customer_id: null, customer_email: "guest@x.test", data: { name: "Ada" } });
    expect(rowOf(COMPANION)).toMatchObject({ customer_id: null, customer_email: "owner@x.test" });
    expect(sleepersOf(BOUGHT).map((x) => x.name)).toEqual(["Ana"]);
    expect(customer("jorge@x.test")!.marketing_email).toBe("not_subscribed");
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("when the second build changed meanwhile, the first is put back as it was, and no new name is left", async () => {
    const responses = h.db.mp_config_responses!;
    let reads = 0;
    Object.defineProperty(h.db, "mp_config_responses", {
      configurable: true,
      get: () => {
        reads += 1;
        if (reads === 4) responses.find((r) => r.id === COMPANION)!.updated_at = "2026-12-18T00:00:00.000Z";
        return responses;
      },
      set: () => {},
    });
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: true, pillowFor: { newName: "Mei" } }, ANCHOR);
    expect(res.status).toBe(409);
    const anchor = responses.find((r) => r.id === ANCHOR)!;
    expect(anchor).toMatchObject({ customer_id: null, customer_email: "guest@x.test", customer_phone: null, data: { name: "Ada" } });
    expect(responses.find((r) => r.id === COMPANION)).toMatchObject({ customer_id: null, customer_email: "guest@x.test" });
    expect(sleepersOf(BOUGHT).map((x) => x.name)).toEqual(["Ana"]);
    expect(customer("jorge@x.test")!.marketing_email).toBe("not_subscribed");
    expect(h.audit.mock.calls.map(([a]) => a.action)).toEqual(["customer_sleeper.create", "customer_sleeper.remove"]);
  });
});

describe("POST /api/results/[id]/customer — a build the put-back could not undo", () => {
  const ANCHOR = "aaaaaaaa-aaaa-4aaa-8aaa-0000000000a1";
  const COMPANION = "aaaaaaaa-aaaa-4aaa-8aaa-0000000000b2";
  const member = (id: string, row: Record<string, unknown> = {}) => ({
    id,
    paired_build_id: ANCHOR,
    product_type: "pillow",
    status: "declined",
    source: "online_purchase",
    payment_intent_id: "pi_pair",
    customer_id: null,
    customer_email: "guest@x.test",
    customer_phone: null,
    data: { name: "Ada" },
    updated_at: SAVED_AT,
    ...row,
  });
  const rowOf = (id: string) => h.db.mp_config_responses!.find((r) => r.id === id)!;

  beforeEach(() => {
    h.db.mp_config_responses = [member(ANCHOR), member(COMPANION, { product_type: "bolster", data: { heightCm: "158" } })];
  });

  it("keeps the new name, audits the build that stayed linked, and says which one it is", async () => {
    h.failingUpdates = new Set([2, 3]);
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { newName: "Mei" } }, ANCHOR);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toMatchObject({ customerId: BOUGHT, email: "jorge@x.test", resultIds: [ANCHOR] });
    expect(body.error).toBe(
      "The Mpillow stayed linked to jorge@x.test, but the Mbolster didn't link. Reload, then link the Mbolster again.",
    );
    const mei = h.db.customer_sleepers!.find((x) => x.name === "Mei");
    expect(mei).toMatchObject({ customer_id: BOUGHT, created_by: "staff" });
    expect(rowOf(ANCHOR)).toMatchObject({ customer_id: BOUGHT, data: { pillowFor: "other", sleeperId: mei!.id } });
    expect(rowOf(COMPANION)).toMatchObject({ customer_id: null, customer_email: "guest@x.test" });
    const links = h.audit.mock.calls.map(([a]) => a).filter((a) => a.action === "result.customer_link");
    expect(links.map((a) => a.entityId)).toEqual([ANCHOR]);
    expect(links[0]!.before).toMatchObject({ customer_id: null, customer_email: "guest@x.test" });
    expect(h.audit.mock.calls.map(([a]) => a.action)).not.toContain("customer_sleeper.remove");
  });

  it("a put-back that works leaves nothing linked and no audit, as before", async () => {
    h.failingUpdates = new Set([2]);
    const res = await post({ mode: "link", customerId: BOUGHT, marketingEmail: false, pillowFor: { newName: "Mei" } }, ANCHOR);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "database down" });
    expect(rowOf(ANCHOR)).toMatchObject({ customer_id: null, customer_email: "guest@x.test" });
    expect(rowOf(ANCHOR).data).toEqual({ name: "Ada" });
    expect(h.db.customer_sleepers!.map((x) => x.name)).not.toContain("Mei");
    expect(h.audit.mock.calls.map(([a]) => a.action)).toEqual(["customer_sleeper.create", "customer_sleeper.remove"]);
  });
});
