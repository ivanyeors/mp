import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { ADMIN_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import { measurementServiceKey } from "@/lib/pricing/service-lines";

type Actor = {
  userId: string;
  email: string;
  memberId: string;
  roleKey: string;
  isOwner: boolean;
  grantsAll: boolean;
  permissions: ReadonlySet<Permission>;
};

const h = vi.hoisted(() => ({ db: {} as FakeDb, ctx: null as Actor | null }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse } = await import("next/server");
  const allowed = (perms: string[]) => {
    if (!h.ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return perms.some((p) => h.ctx!.permissions.has(p as Permission)) ? null : NextResponse.json({ error: "You don't have permission to change this" }, { status: 403 });
  };
  return {
    getAdminContext: vi.fn(async () => h.ctx),
    requireAnyAdmin: vi.fn(async (perms: string[]) => allowed(perms)),
    requireAdmin: vi.fn(async (perm: string) => allowed([perm])),
  };
});
vi.mock("@/lib/auth/user", () => ({ getAuthUser: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/rate-limit", () => ({
  clientIp: () => "127.0.0.1",
  rateLimitExceeded: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/staff/admin", () => ({
  isPickableStaffProfile: vi.fn(async (id: string) =>
    (h.db.mp_staff ?? []).some((p) => p.id === id && p.archived_at == null),
  ),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          const q = client.from(table);
          if (table !== "mp_config_responses") return q;
          const read = q.maybeSingle;
          return Object.assign(q, { maybeSingle: async () => structuredClone(await read()) });
        },
      };
    },
  };
});

const { POST } = await import("@/app/api/mp-config/responses/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const WEI = "11111111-1111-4111-8111-111111111111";
const JESS = "22222222-2222-4222-8222-222222222222";
const OLD_HAND = "33333333-3333-4333-8333-333333333333";
const OWEN = "44444444-4444-4444-8444-444444444444";
const ADELE = "55555555-5555-4555-8555-555555555555";
const LEE = "66666666-6666-4666-8666-666666666666";

const everything = new Set<Permission>(ADMIN_PERMISSIONS);
const OWNER: Actor = { userId: "auth-owner", email: "owner@x.test", memberId: "m-owner", roleKey: "owner", isOwner: true, grantsAll: true, permissions: everything };
const ADMIN: Actor = { userId: "auth-admin", email: "admin@x.test", memberId: "m-admin", roleKey: "admin", isOwner: false, grantsAll: true, permissions: everything };
const LEAD: Actor = {
  userId: "auth-lead",
  email: "lead@x.test",
  memberId: "m-lead",
  roleKey: "studio-lead",
  isOwner: false,
  grantsAll: false,
  permissions: new Set<Permission>(["results", "results-edit"]),
};

const PAID = {
  id: ID,
  data: { name: "Hannah", shoulderLength: "41" },
  is_final: true,
  status: "captured",
  source: "manual",
  product_type: "pillow",
  suggested_tier: "premium",
  assigned_tier: "premium",
  final_amount: 396,
  authorized_amount: null,
  payment_intent_id: null,
  order_id: ORDER,
  access_token: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  customer_id: null,
  customer_email: "hannah@example.com",
  location_id: null,
  measured_by_type: "staff",
  measured_by_staff_id: WEI,
};

const seed = (row: Record<string, unknown> = {}) => {
  h.db.mp_config_responses = [{ ...PAID, ...row }];
};

const post = (measuredBy: Record<string, unknown>, id = ID) =>
  POST(
    new Request("https://x.test/api/mp-config/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, data: {}, measuredBy }),
    }),
  );

const send = (body: Record<string, unknown>) =>
  POST(
    new Request("https://x.test/api/mp-config/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ID, data: {}, ...body }),
    }),
  );

const row = (id: string) => h.db.mp_config_responses!.find((r) => r.id === id)!;
const result = () => row(ID);
const work = () => h.db.admin_audit_log ?? [];
const toStaff = (staffId: string) => ({ type: "staff", staffId });
const toCustomer = { type: "by_user" };

beforeEach(() => {
  h.ctx = null;
  h.db = {
    mp_staff: [
      { id: WEI, name: "Wei", admin_user_id: "m-floor", archived_at: null },
      { id: JESS, name: "Jess", admin_user_id: "m-floor", archived_at: null },
      { id: OLD_HAND, name: "Old hand", admin_user_id: "m-floor", archived_at: "2026-01-01T00:00:00Z" },
      { id: OWEN, name: "Owen", admin_user_id: "m-owner", archived_at: null },
      { id: ADELE, name: "Adele", admin_user_id: "m-admin", archived_at: null },
      { id: LEE, name: "Lee", admin_user_id: "m-lead", archived_at: null },
    ],
    mp_config_responses: [],
    mp_config_response_photos: [],
    admin_audit_log: [],
  };
});

describe("on a submitted Result, Owners and Admins choose which Staff profile did the customisation", () => {
  it.each([
    ["Owner", OWNER, OWEN],
    ["Admin", ADMIN, ADELE],
  ])("%s moves a paid Result from one Staff profile to another, recorded as theirs", async (_who, actor, profile) => {
    seed();
    h.ctx = actor;
    const before = structuredClone(result());
    const res = await post(toStaff(JESS));
    expect(res.status).toBe(200);
    expect(result()).toEqual({ ...before, measured_by_type: "staff", measured_by_staff_id: JESS });
    expect(work()).toEqual([
      expect.objectContaining({
        action: "result.measured_by_change",
        entity_type: "mp_config_response",
        entity_id: ID,
        actor_id: actor.userId,
        actor_profile_id: profile,
        before: { measured_by_type: "staff", measured_by_staff_id: WEI },
        after: { measured_by_type: "staff", measured_by_staff_id: JESS },
      }),
    ]);
  });

  it("leaves the measurement fee, the amounts and the payment state as they were", async () => {
    seed();
    h.ctx = OWNER;
    const before = structuredClone(result());
    expect((await post(toStaff(JESS))).status).toBe(200);
    const after = result();
    expect(measurementServiceKey(after)).toBe(measurementServiceKey(before));
    expect(measurementServiceKey(after)).toBe("measurement_premium");
    for (const key of ["status", "is_final", "final_amount", "authorized_amount", "payment_intent_id", "order_id"]) {
      expect(after[key], key).toEqual(before[key]);
    }
  });

  it("a custom role with Results: make changes is refused, and nothing is written", async () => {
    seed();
    h.ctx = LEAD;
    const before = structuredClone(result());
    const res = await post(toStaff(JESS));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/Owner or Admin/);
    expect(result()).toEqual(before);
    expect(work()).toEqual([]);
  });

  it("still refuses an archived profile, for an Owner too", async () => {
    seed();
    h.ctx = OWNER;
    const res = await post(toStaff(OLD_HAND));
    expect(res.status).toBe(400);
    expect(result().measured_by_staff_id).toBe(WEI);
    expect(work()).toEqual([]);
  });

  it("saving the same Staff profile again is not a change, for anyone with Results", async () => {
    seed();
    h.ctx = LEAD;
    expect((await post(toStaff(WEI))).status).toBe(200);
    expect(work()).toEqual([]);
  });
});

describe("on a submitted Result, Staff and the customer never swap, because that changes the measurement fee", () => {
  it.each([
    ["Owner", OWNER],
    ["Admin", ADMIN],
    ["a custom role", LEAD],
  ])("%s cannot switch a Staff Result to the customer", async (_who, actor) => {
    seed();
    h.ctx = actor;
    const before = structuredClone(result());
    const res = await post(toCustomer);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/measurement fee/);
    expect(result()).toEqual(before);
    expect(work()).toEqual([]);
  });

  it.each([
    ["Owner", OWNER],
    ["Admin", ADMIN],
    ["a custom role", LEAD],
  ])("%s cannot switch a customer-measured Result to Staff", async (_who, actor) => {
    seed({ measured_by_type: "by_user", measured_by_staff_id: null });
    h.ctx = actor;
    const before = structuredClone(result());
    const res = await post(toStaff(JESS));
    expect(res.status).toBe(400);
    expect(result()).toEqual(before);
    expect(work()).toEqual([]);
  });

  it("a submitted Result with nobody recorded counts as the customer's, so Staff cannot be added", async () => {
    seed({ measured_by_type: null, measured_by_staff_id: null });
    h.ctx = OWNER;
    expect((await post(toStaff(JESS))).status).toBe(400);
    expect(result().measured_by_type).toBeNull();
  });
});

describe("a Result not yet submitted behaves as before", () => {
  const draft = { is_final: false, status: null, order_id: null, final_amount: null };

  it("a custom role moves it between Staff profiles", async () => {
    seed(draft);
    h.ctx = LEAD;
    expect((await post(toStaff(JESS))).status).toBe(200);
    expect(result()).toMatchObject({ measured_by_type: "staff", measured_by_staff_id: JESS });
    expect(work().map((r) => r.action)).toEqual(["result.measured_by_change"]);
  });

  it("a custom role switches it from Staff to the customer and back", async () => {
    seed(draft);
    h.ctx = LEAD;
    expect((await post(toCustomer)).status).toBe(200);
    expect(result()).toMatchObject({ measured_by_type: "by_user", measured_by_staff_id: null });
    expect((await post(toStaff(JESS))).status).toBe(200);
    expect(result()).toMatchObject({ measured_by_type: "staff", measured_by_staff_id: JESS });
  });

});

describe("on a Result Staff finished by hand, only an Owner or Admin changes Measured by", () => {
  const HAND_FINISHED = {
    is_final: false,
    status: "held",
    order_id: null,
    assigned_at: null,
    assigned_size: "M",
    assigned_tier: "premium",
    final_amount: 436,
  };

  it.each([
    ["Owner", OWNER, OWEN],
    ["Admin", ADMIN, ADELE],
  ])("%s moves it from one Staff profile to another, recorded as theirs", async (_who, actor, profile) => {
    seed(HAND_FINISHED);
    h.ctx = actor;
    const before = structuredClone(result());
    const res = await post(toStaff(JESS));
    expect(res.status).toBe(200);
    expect(result()).toEqual({ ...before, measured_by_type: "staff", measured_by_staff_id: JESS });
    expect(work()).toEqual([
      expect.objectContaining({
        action: "result.measured_by_change",
        entity_type: "mp_config_response",
        entity_id: ID,
        actor_id: actor.userId,
        actor_profile_id: profile,
        before: { measured_by_type: "staff", measured_by_staff_id: WEI },
        after: { measured_by_type: "staff", measured_by_staff_id: JESS },
      }),
    ]);
  });

  it("leaves the measurement fee, the amounts and the payment state as they were", async () => {
    seed(HAND_FINISHED);
    h.ctx = ADMIN;
    const before = structuredClone(result());
    expect((await post(toStaff(JESS))).status).toBe(200);
    const after = result();
    expect(measurementServiceKey(after)).toBe("measurement_premium");
    for (const key of ["status", "is_final", "final_amount", "authorized_amount", "payment_intent_id", "order_id", "assigned_at"]) {
      expect(after[key], key).toEqual(before[key]);
    }
  });

  it.each(["held", "assigned", "awaiting_payment", "captured", "cancelled"])(
    "a custom role with Results: make changes is refused once it is %s, and nothing is written",
    async (status) => {
      seed({ ...HAND_FINISHED, status, order_id: status === "awaiting_payment" || status === "captured" ? ORDER : null });
      h.ctx = LEAD;
      const before = structuredClone(result());
      const res = await post(toStaff(JESS));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toMatch(/Owner or Admin/);
      expect(result()).toEqual(before);
      expect(work()).toEqual([]);
    },
  );

  it.each([
    ["Owner", OWNER],
    ["Admin", ADMIN],
    ["a custom role", LEAD],
  ])("%s cannot switch it between Staff and the customer, which would change the measurement fee", async (_who, actor) => {
    h.ctx = actor;
    for (const [from, to] of [
      [{ measured_by_type: "staff", measured_by_staff_id: WEI }, toCustomer],
      [{ measured_by_type: "by_user", measured_by_staff_id: null }, toStaff(JESS)],
      [{ measured_by_type: null, measured_by_staff_id: null }, toStaff(JESS)],
    ] as const) {
      seed({ ...HAND_FINISHED, ...from });
      const before = structuredClone(result());
      const res = await post(to);
      expect(res.status, JSON.stringify(from)).toBe(400);
      expect((await res.json()).error).toMatch(/measurement fee/);
      expect(result()).toEqual(before);
    }
    expect(work()).toEqual([]);
  });

  it("the lock starts once Staff finish it: a custom role picks who measured on the Draft, then cannot after", async () => {
    seed({ is_final: false, status: null, order_id: null, assigned_size: null, assigned_tier: null, final_amount: null });
    h.ctx = LEAD;
    expect((await post(toStaff(JESS))).status).toBe(200);
    Object.assign(result(), { status: "held", assigned_size: "M", assigned_tier: "premium", final_amount: 436 });
    expect((await post(toStaff(WEI))).status).toBe(403);
    expect(result()).toMatchObject({ measured_by_type: "staff", measured_by_staff_id: JESS });
    expect(work().map((r) => r.action)).toEqual(["result.measured_by_change"]);
  });

  it("a custom role still sends it to the group, and saving the same Staff profile is not a change", async () => {
    seed(HAND_FINISHED);
    h.ctx = LEAD;
    expect((await post(toStaff(WEI))).status).toBe(200);
    expect((await send({ isFinal: true })).status).toBe(200);
    expect(result()).toMatchObject({ is_final: true, measured_by_type: "staff", measured_by_staff_id: WEI });
  });
});

describe("on a submitted Paired build, the Owner's or Admin's pick names both builds", () => {
  const COMPANION = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const OLD_COMPANION = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const pair = (row: Record<string, unknown> = {}) => {
    h.db.mp_config_responses = [
      { ...PAID, paired_build_id: ID, ...row },
      {
        ...PAID,
        id: COMPANION,
        product_type: "bolster",
        suggested_tier: null,
        assigned_tier: null,
        final_amount: 190,
        data: { height_cm: 172 },
        paired_build_id: ID,
        ...row,
      },
      { ...PAID, id: OLD_COMPANION, product_type: "bolster", status: "declined", order_id: null, paired_build_id: ID, ...row },
    ];
  };
  const measurers = () => h.db.mp_config_responses!.map((r) => [r.id, r.measured_by_staff_id]);

  it.each([
    ["Owner, from the Mpillow", OWNER, ID],
    ["Admin, from the Mbolster", ADMIN, COMPANION],
  ])("%s moves both builds to the new Staff profile, one audit row each", async (_who, actor, from) => {
    pair();
    h.ctx = actor;
    const before = structuredClone(h.db.mp_config_responses!);
    expect((await post(toStaff(JESS), from)).status).toBe(200);
    expect(measurers()).toEqual([
      [ID, JESS],
      [COMPANION, JESS],
      [OLD_COMPANION, WEI],
    ]);
    for (const [i, now] of h.db.mp_config_responses!.entries()) {
      expect(now).toEqual({ ...before[i], measured_by_staff_id: now.measured_by_staff_id });
    }
    expect(work().map((r) => [r.action, r.entity_id, r.actor_id]).sort()).toEqual(
      [
        ["result.measured_by_change", ID, actor.userId],
        ["result.measured_by_change", COMPANION, actor.userId],
      ].sort(),
    );
    for (const r of work()) {
      expect(r.entity_type).toBe("mp_config_response");
      expect(r.before).toEqual({ measured_by_type: "staff", measured_by_staff_id: WEI });
      expect(r.after).toEqual({ measured_by_type: "staff", measured_by_staff_id: JESS, paired_build_id: ID });
    }
  });

  it("never switches the other build between Staff and the customer", async () => {
    pair();
    Object.assign(row(COMPANION), { measured_by_type: "by_user", measured_by_staff_id: null });
    h.ctx = OWNER;
    expect((await post(toStaff(JESS), ID)).status).toBe(200);
    expect(row(ID)).toMatchObject({ measured_by_type: "staff", measured_by_staff_id: JESS });
    expect(row(COMPANION)).toMatchObject({ measured_by_type: "by_user", measured_by_staff_id: null });
    expect(work().map((r) => r.entity_id)).toEqual([ID]);
  });

  it("picking the profile a build already names still moves its Staff partner, recording only the partner", async () => {
    pair();
    row(ID).measured_by_staff_id = JESS;
    h.ctx = OWNER;
    expect((await post(toStaff(JESS), ID)).status).toBe(200);
    expect(measurers()).toEqual([
      [ID, JESS],
      [COMPANION, JESS],
      [OLD_COMPANION, WEI],
    ]);
    expect(work()).toEqual([
      expect.objectContaining({
        action: "result.measured_by_change",
        entity_id: COMPANION,
        before: { measured_by_type: "staff", measured_by_staff_id: WEI },
        after: { measured_by_type: "staff", measured_by_staff_id: JESS, paired_build_id: ID },
      }),
    ]);
  });

  it.each([
    ["the Mpillow", ID, COMPANION],
    ["the Mbolster", COMPANION, ID],
  ])("never moves the partner onto an archived profile re-picked on %s", async (_side, from, partner) => {
    pair();
    row(from).measured_by_staff_id = OLD_HAND;
    row(partner).measured_by_staff_id = JESS;
    h.ctx = OWNER;
    const before = structuredClone(h.db.mp_config_responses!);
    const res = await post(toStaff(OLD_HAND), from);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("That staff profile is archived or no longer exists. Pick another.");
    expect(h.db.mp_config_responses).toEqual(before);
    expect(work()).toEqual([]);
  });

  it("only an Owner or Admin repairs the partner that way", async () => {
    pair();
    row(ID).measured_by_staff_id = JESS;
    h.ctx = LEAD;
    expect((await post(toStaff(JESS), ID)).status).toBe(200);
    expect(row(COMPANION).measured_by_staff_id).toBe(WEI);
    expect(work()).toEqual([]);
  });

  it("a custom role is refused on either build, and neither changes", async () => {
    pair();
    h.ctx = LEAD;
    expect((await post(toStaff(JESS), COMPANION)).status).toBe(403);
    expect((await post(toStaff(JESS), ID)).status).toBe(403);
    expect(measurers().every(([, staff]) => staff === WEI)).toBe(true);
    expect(work()).toEqual([]);
  });

  it("a pair not yet submitted changes only the build it was set on, as before", async () => {
    pair({ is_final: false, status: null, order_id: null });
    h.ctx = LEAD;
    expect((await post(toStaff(JESS), ID)).status).toBe(200);
    expect(measurers()).toEqual([
      [ID, JESS],
      [COMPANION, WEI],
      [OLD_COMPANION, WEI],
    ]);
    expect(work().map((r) => r.entity_id)).toEqual([ID]);
  });

  it("a pair Staff finished by hand is refused to a custom role, and an Owner's pick names both builds", async () => {
    pair({ is_final: false, order_id: null });
    for (const id of [ID, COMPANION]) row(id).status = "held";
    h.ctx = LEAD;
    expect((await post(toStaff(JESS), COMPANION)).status).toBe(403);
    expect(measurers().every(([, staff]) => staff === WEI)).toBe(true);
    h.ctx = OWNER;
    expect((await post(toStaff(JESS), ID)).status).toBe(200);
    expect(measurers()).toEqual([
      [ID, JESS],
      [COMPANION, JESS],
      [OLD_COMPANION, WEI],
    ]);
    expect(work().map((r) => r.entity_id).sort()).toEqual([ID, COMPANION].sort());
  });
});

describe("a submitted Result cannot go back to a draft, which would lift the lock", () => {
  it.each([
    ["Owner", OWNER],
    ["Admin", ADMIN],
    ["a custom role", LEAD],
  ])("%s is refused at the first step of un-sending then switching to the customer, and nothing is written", async (_who, actor) => {
    seed({ status: "held", order_id: null, final_amount: null });
    h.ctx = actor;
    const before = structuredClone(result());
    const res = await send({ isFinal: false });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("This Result was sent, so it can't go back to a draft.");
    expect(result()).toEqual(before);
    expect((await send({ isFinal: true, measuredBy: toCustomer })).status).toBe(400);
    expect(result()).toEqual(before);
    expect(work()).toEqual([]);
  });

  it.each([
    ["keeping the same Staff profile", toStaff(WEI)],
    ["switching to the customer", toCustomer],
  ])("refuses un-sending in one request, %s", async (_how, measuredBy) => {
    seed({ status: "held", order_id: null, final_amount: null });
    h.ctx = OWNER;
    const before = structuredClone(result());
    const res = await send({ isFinal: false, measuredBy });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("This Result was sent, so it can't go back to a draft.");
    expect(result()).toEqual(before);
    expect(measurementServiceKey(result())).toBe("measurement_premium");
    expect(work()).toEqual([]);
  });

  it("isFinal false on a Result not yet sent is saved as before", async () => {
    seed({ is_final: false, status: null, order_id: null, final_amount: null });
    h.ctx = LEAD;
    expect((await send({ isFinal: false, measuredBy: toCustomer })).status).toBe(200);
    expect(result()).toMatchObject({ is_final: false, measured_by_type: "by_user", measured_by_staff_id: null });
  });
});
