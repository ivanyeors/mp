import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Staff = { userId: string; email: string; memberId: string; grantsAll?: boolean };

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  staff: null as Staff | null,
  failAudit: false,
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/admin", () => ({
  requireAnyAdmin: vi.fn().mockResolvedValue(null),
  requireAdmin: vi.fn().mockResolvedValue(null),
  getAdminContext: vi.fn(async () => h.staff),
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/rate-limit", () => ({
  clientIp: () => "127.0.0.1",
  rateLimitExceeded: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/results/access", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/access")>()),
  requireResultAccess: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/lib/staff/admin", () => ({ isPickableStaffProfile: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/results/instore-finalize", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/instore-finalize")>()),
  buildInstoreReviewOnlyPatch: vi.fn(async () => ({ is_final: true, status: "held", source: "manual" })),
}));
vi.mock("@/lib/results/sizing-photos", () => ({
  sizingPhotosForTelegram: vi.fn(async () => ({ front: null, side: null, notes: [] })),
}));
vi.mock("@/lib/config-upload", () => ({ listConfigUploads: vi.fn(async () => []) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          const q = client.from(table);
          if (table === "mp_config_responses") {
            const read = q.maybeSingle;
            return Object.assign(q, { maybeSingle: async () => structuredClone(await read()) });
          }
          if (table !== "admin_audit_log" || !h.failAudit) return q;
          return { ...q, insert: () => Promise.resolve({ data: null, error: { message: "insert refused" } }) };
        },
      };
    },
  };
});

const { POST } = await import("@/app/api/mp-config/responses/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SOLO = "11111111-1111-4111-8111-111111111111";
const JESS = "22222222-2222-4222-8222-222222222222";
const SHOP = "33333333-3333-4333-8333-333333333333";
const ANOTHER_SHOP = "44444444-4444-4444-8444-444444444444";
const STAFF: Staff = { userId: "auth-solo", email: "solo@x.test", memberId: "m-solo" };

const MEASURED = { name: "Ada", shoulderLength: "40", neckToBack: "10", headToBack: "20", neckLength: "8" };

const post = (body: Record<string, unknown>) =>
  POST(
    new Request("https://x.test/api/mp-config/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ID, ...body }),
    }),
  );

const work = () => h.db.admin_audit_log ?? [];
const actions = () => work().map((r) => r.action);
const result = () => h.db.mp_config_responses!.find((r) => r.id === ID)!;

const seed = (row: Record<string, unknown>) => {
  h.db.mp_config_responses = [
    {
      id: ID,
      data: MEASURED,
      is_final: false,
      status: null,
      source: null,
      measured_by_type: "staff",
      measured_by_staff_id: SOLO,
      location_id: SHOP,
      ...row,
    },
  ];
};

beforeEach(() => {
  h.staff = null;
  h.failAudit = false;
  h.db = {
    mp_staff: [
      { id: SOLO, name: "Solo", admin_user_id: "m-solo", archived_at: null },
      { id: JESS, name: "Jess", admin_user_id: "m-other", archived_at: null },
    ],
    mp_config_responses: [],
    mp_config_response_photos: [],
    admin_audit_log: [],
  };
});

describe("the configurator records Staff work only for Staff", () => {
  it("a guest's autosave of a Draft writes nothing", async () => {
    seed({ measured_by_type: "by_user", measured_by_staff_id: null });
    const res = await post({ autosave: true, data: { ...MEASURED, shoulderLength: "41" } });
    expect(res.status).toBe(200);
    expect(result().data).toMatchObject({ shoulderLength: "41" });
    expect(work()).toEqual([]);
  });

  it("a guest starting a Draft writes nothing", async () => {
    const res = await post({ autosave: true, data: { name: "Ada" } });
    expect(res.status).toBe(200);
    expect(result()).toBeDefined();
    expect(work()).toEqual([]);
  });

  it("a Staff autosave of a Draft writes nothing, even when it changes measurements and Measured by", async () => {
    seed({});
    h.staff = STAFF;
    const res = await post({
      autosave: true,
      data: { ...MEASURED, shoulderLength: "42" },
      measuredBy: { type: "staff", staffId: JESS },
      locationId: ANOTHER_SHOP,
    });
    expect(res.status).toBe(200);
    expect(result()).toMatchObject({ measured_by_staff_id: JESS, location_id: ANOTHER_SHOP });
    expect(work()).toEqual([]);
  });

  it("a guest finishing their own Draft writes nothing", async () => {
    seed({ measured_by_type: "by_user", measured_by_staff_id: null });
    const res = await post({ isFinal: true, data: MEASURED });
    expect(res.status).toBe(200);
    expect(result()).toMatchObject({ is_final: true, status: "held" });
    expect(work()).toEqual([]);
  });
});

describe("Staff work on a Result from the configurator", () => {
  it("a Staff finalize writes result.send_to_build_team, naming the login and its profile", async () => {
    seed({});
    h.staff = STAFF;
    const res = await post({ isFinal: true, data: MEASURED });
    expect(res.status).toBe(200);
    expect(result()).toMatchObject({ is_final: true, status: "held" });
    expect(work()).toEqual([
      expect.objectContaining({
        actor_id: "auth-solo",
        actor_email: "solo@x.test",
        actor_profile_id: SOLO,
        action: "result.send_to_build_team",
        entity_type: "mp_config_response",
        entity_id: ID,
        before: { status: null },
        after: { is_final: true, status: "held" },
      }),
    ]);
  });

  it("the configurator's finalize, sent as an autosave, writes result.send_to_build_team too", async () => {
    seed({});
    h.staff = STAFF;
    expect((await post({ autosave: true, isFinal: true, data: MEASURED })).status).toBe(200);
    expect(actions()).toEqual(["result.send_to_build_team"]);
  });

  it("sending an already-final Result again writes nothing new", async () => {
    seed({ is_final: true, status: "held" });
    h.staff = STAFF;
    expect((await post({ isFinal: true, data: MEASURED })).status).toBe(200);
    expect(actions()).not.toContain("result.send_to_build_team");
  });

  it("a Staff device starting a Draft records who measured it", async () => {
    h.staff = STAFF;
    const res = await post({ autosave: true, data: { name: "Ada" } });
    expect(res.status).toBe(200);
    expect(result()).toMatchObject({ measured_by_type: "staff", measured_by_staff_id: SOLO });
    expect(work()).toEqual([
      expect.objectContaining({
        action: "result.measured_by_set",
        actor_profile_id: SOLO,
        entity_id: ID,
        after: { measured_by_type: "staff", measured_by_staff_id: SOLO },
      }),
    ]);
  });

  it("an Admin editing a submitted Result records the changed measurements, Measured by and Location", async () => {
    seed({ status: "held", is_final: true });
    h.staff = { ...STAFF, grantsAll: true };
    const res = await post({
      data: { ...MEASURED, shoulderLength: "42", notes: "" },
      measuredBy: { type: "staff", staffId: JESS },
      locationId: ANOTHER_SHOP,
    });
    expect(res.status).toBe(200);
    expect(actions().sort()).toEqual(
      ["result.location_change", "result.measured_by_change", "result.measurements_edit"].sort(),
    );
    const by = Object.fromEntries(work().map((r) => [r.action, r]));
    expect(by["result.measurements_edit"]).toMatchObject({ after: { changed: ["shoulderLength"] } });
    expect(by["result.measurements_edit"]!.before ?? null).toBeNull();
    expect(by["result.measured_by_change"]).toMatchObject({
      before: { measured_by_type: "staff", measured_by_staff_id: SOLO },
      after: { measured_by_type: "staff", measured_by_staff_id: JESS },
    });
    expect(by["result.location_change"]).toMatchObject({
      before: { location_id: SHOP },
      after: { location_id: ANOTHER_SHOP },
    });
  });

  it("a measurement edit names only the answers that changed, never what they were or became", async () => {
    const answers = {
      name: "Ada Quinn",
      notes: "Wakes with a stiff neck after night shifts",
      bloodPressureLevel: "high",
      acidReflux: "yes",
      sleepPainAreas: ["neck"],
    };
    const edited = {
      name: "Ada Lovelace-Quinn",
      notes: "Sharp pain in the lower back since the surgery",
      bloodPressureLevel: "low",
      acidReflux: "no",
      sleepPainAreas: ["lower-back", "hips"],
    };
    seed({ status: "held", is_final: true, data: { ...MEASURED, ...answers } });
    h.staff = STAFF;
    expect((await post({ data: { ...MEASURED, ...edited } })).status).toBe(200);
    expect(work()).toEqual([
      expect.objectContaining({
        action: "result.measurements_edit",
        entity_id: ID,
        after: { changed: ["acidReflux", "bloodPressureLevel", "name", "notes", "sleepPainAreas"] },
      }),
    ]);
    const written = JSON.stringify(work()[0]);
    for (const value of [...Object.values(answers), ...Object.values(edited)].flat()) {
      expect(written, `the Audit Log row carries the answer ${value}`).not.toContain(JSON.stringify(value));
    }
  });

  it("Staff saving a submitted Result unchanged records nothing", async () => {
    seed({ status: "held", is_final: true });
    h.staff = STAFF;
    expect((await post({ data: MEASURED, measuredBy: { type: "staff", staffId: SOLO } })).status).toBe(200);
    expect(work()).toEqual([]);
  });

  it("a failing audit insert does not change the finalize response or the Result", async () => {
    seed({});
    h.staff = STAFF;
    const recorded = await (await post({ isFinal: true, data: MEASURED })).json();
    const recordedRow = { ...result() };

    seed({});
    h.db.admin_audit_log = [];
    h.failAudit = true;
    const res = await post({ isFinal: true, data: MEASURED });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(recorded);
    expect(result()).toEqual(recordedRow);
    expect(work()).toEqual([]);
  });
});
