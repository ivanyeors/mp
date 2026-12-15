import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  audit: vi.fn(),
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const fake = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          const q = fake.from(table) as ReturnType<typeof fake.from> & { upsert?: unknown };
          q.upsert = async (row: Record<string, unknown>) => {
            const list = (h.db[table] ??= []);
            const at = list.findIndex((r) => r.fitting_id === row.fitting_id && r.view === row.view);
            if (at >= 0) list[at] = { ...list[at], ...row };
            else list.push({ ...row });
            return { error: null };
          };
          return q;
        },
      };
    },
  };
});
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.audit }));
vi.mock("@/lib/staff/working-as", () => ({
  actingProfile: () => Promise.resolve({ id: "p-mei", name: "Mei" }),
}));
vi.mock("@/lib/results/sizing-photo-webp", () => ({
  sizingPhotoAsWebp: () => Promise.resolve({ dataUrl: "data:image/webp;base64,V0VCUA==", byteSize: 4 }),
}));

const records = await import("../[id]/fittings/route");
const record = await import("../[id]/fittings/[fittingId]/route");
const photo = await import("../[id]/fittings/[fittingId]/photos/[view]/route");
const { listCustomerFittings } = await import("@/lib/fitting-import/records");

const CUSTOMER = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_CUSTOMER = "aaaaaaaa-0000-4000-8000-000000000002";
const IMPORTED = "bbbbbbbb-0000-4000-8000-000000000001";
const RECORDED = "bbbbbbbb-0000-4000-8000-000000000002";

const role = (id: string, permissions: string[], grantsAll = false) => ({ id, key: id, name: id, grants_all: grantsAll, permissions });

const signIn = (roleId: string) => {
  h.identity = { id: `auth-${roleId}`, email: `${roleId}@x.test` };
  h.db.admin_users = [
    { id: `m-${roleId}`, email: `${roleId}@x.test`, role_id: roleId, is_active: true, auth_user_id: `auth-${roleId}` },
  ];
};

const answers = {
  fittedOn: "2026-11-20",
  unit: "in",
  shoulderLength: "18",
  neckToBack: "2.5",
  headToBack: "0.5",
  neckLength: "",
  gender: "female",
  ageGroup: "",
  bloodPressureLevel: "",
  bedFirmness: "firm",
  earDiscomfortSideSleep: "",
  acidReflux: "no",
  usesBolster: "",
  sleepPainAreas: ["neck"],
  sleepPositionType: ["side"],
  notes: "",
};

const json = (method: string, body: unknown) =>
  new Request("https://x.test/", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const forCustomer = (id = CUSTOMER) => ({ params: Promise.resolve({ id }) });
const forFitting = (fittingId: string, id = CUSTOMER) => ({ params: Promise.resolve({ id, fittingId }) });
const forPhoto = (fittingId: string, view: string) => ({ params: Promise.resolve({ id: CUSTOMER, fittingId, view }) });
const JPEG = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]).toString("base64")}`;

beforeEach(() => {
  h.audit.mockReset();
  h.db = {
    admin_roles: [
      role("owner", [], true),
      role("crm-fitter", ["customers", "customers-edit", "customer-fittings"]),
      role("crm-editor", ["customers", "customers-edit"]),
      role("crm-viewer", ["customers"]),
    ],
    admin_users: [],
    mp_staff: [{ id: "p-mei", name: "Mei" }],
    customers: [{ id: CUSTOMER }, { id: OTHER_CUSTOMER }],
    customer_fittings: [
      { id: IMPORTED, customer_id: CUSTOMER, source: "google_form", fitted_at: "2025-06-01T02:00:00.000Z", recommended_size: "S", sleep_symptoms: [] },
      { id: RECORDED, customer_id: CUSTOMER, source: "staff", fitted_at: "2026-10-01T04:00:00.000Z", gender: "Male", sleep_symptoms: [] },
    ],
    customer_fitting_photos: [],
  };
});

describe.each(["crm-viewer", "crm-editor"])("a role without customer-fittings (%s)", (roleId) => {
  beforeEach(() => signIn(roleId));

  it("cannot add, change or remove a fitting or its photos, and nothing is written", async () => {
    expect((await records.POST(json("POST", answers), forCustomer())).status).toBe(403);
    expect((await record.PUT(json("PUT", answers), forFitting(RECORDED))).status).toBe(403);
    expect((await record.DELETE(new Request("https://x.test/", { method: "DELETE" }), forFitting(RECORDED))).status).toBe(403);
    expect((await photo.PUT(json("PUT", { dataUrl: JPEG }), forPhoto(RECORDED, "front"))).status).toBe(403);
    expect((await photo.DELETE(new Request("https://x.test/", { method: "DELETE" }), forPhoto(RECORDED, "front"))).status).toBe(403);
    expect(h.db.customer_fittings).toHaveLength(2);
    expect(h.db.customer_fitting_photos).toHaveLength(0);
    expect(h.audit).not.toHaveBeenCalled();
  });
});

describe.each(["crm-fitter", "owner"])("a role with customer-fittings (%s)", (roleId) => {
  beforeEach(() => signIn(roleId));

  it("adds a Staff-recorded fitting with the questionnaire's answers, read back on the Customer page", async () => {
    const res = await records.POST(json("POST", answers), forCustomer());
    expect(res.status).toBe(200);
    const { fittingId } = await res.json();
    expect(h.db.customer_fittings.find((f) => f.id === fittingId)).toMatchObject({
      customer_id: CUSTOMER,
      source: "staff",
      created_customer: false,
      shoulder_length_in: 18,
      neck_length_in: null,
      gender: "Female",
      bed_firmness: "Firm",
      acid_reflux: false,
      sleep_symptoms: ["Neck pain"],
      sleeper_type: "Side Sleeper",
      serviced_by: "Mei",
      serviced_by_staff_id: "p-mei",
      recorded_by_user_id: `auth-${roleId}`,
    });
    expect(h.db.customer_fittings.find((f) => f.id === fittingId)).not.toHaveProperty("batch_id");
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "customer_fitting.record", entityId: CUSTOMER }));

    const listed = await listCustomerFittings(CUSTOMER);
    expect(listed.find((f) => f.id === fittingId)).toMatchObject({ source: "staff", shoulderLengthIn: 18, servicedBy: "Mei" });
  });

  it("refuses answers that are empty or not the questionnaire's", async () => {
    expect((await records.POST(json("POST", { ...answers, gender: "robot" }), forCustomer())).status).toBe(400);
    expect((await records.POST(json("POST", { ...answers, fittedOn: "2999-01-01" }), forCustomer())).status).toBe(400);
    expect((await records.POST(json("POST", answers), forCustomer("not-a-customer"))).status).toBe(404);
    expect(h.db.customer_fittings).toHaveLength(2);
  });

  it("changes and removes a fitting Staff recorded", async () => {
    expect((await record.PUT(json("PUT", answers), forFitting(RECORDED))).status).toBe(200);
    expect(h.db.customer_fittings.find((f) => f.id === RECORDED)).toMatchObject({ gender: "Female", shoulder_length_in: 18 });
    expect((await record.DELETE(new Request("https://x.test/", { method: "DELETE" }), forFitting(RECORDED))).status).toBe(200);
    expect(h.db.customer_fittings.map((f) => f.id)).toEqual([IMPORTED]);
  });

  it("never changes or removes a fitting the Google Form import brought in, or another Customer's", async () => {
    expect((await record.PUT(json("PUT", answers), forFitting(IMPORTED))).status).toBe(404);
    expect((await record.DELETE(new Request("https://x.test/", { method: "DELETE" }), forFitting(IMPORTED))).status).toBe(404);
    expect((await record.DELETE(new Request("https://x.test/", { method: "DELETE" }), forFitting(RECORDED, OTHER_CUSTOMER))).status).toBe(404);
    expect((await photo.PUT(json("PUT", { dataUrl: JPEG }), forPhoto(IMPORTED, "front"))).status).toBe(404);
    expect(h.db.customer_fittings).toHaveLength(2);
    expect(h.db.customer_fittings.find((f) => f.id === IMPORTED)).toMatchObject({ recommended_size: "S" });
  });

  it("keeps a photo as WebP, serves it back, and removes it", async () => {
    expect((await photo.PUT(json("PUT", { dataUrl: JPEG }), forPhoto(RECORDED, "side"))).status).toBe(200);
    expect(h.db.customer_fitting_photos).toEqual([
      expect.objectContaining({ fitting_id: RECORDED, view: "side", data_url: "data:image/webp;base64,V0VCUA==" }),
    ]);
    expect((await listCustomerFittings(CUSTOMER)).find((f) => f.id === RECORDED)?.photos).toEqual(["side"]);

    const served = await photo.GET(new Request("https://x.test/"), forPhoto(RECORDED, "side"));
    expect(served.status).toBe(200);
    expect(served.headers.get("Content-Type")).toBe("image/webp");
    expect(served.headers.get("Cache-Control")).toBe("private, no-store");
    expect(Buffer.from(await served.arrayBuffer()).toString()).toBe("WEBP");

    expect((await photo.PUT(json("PUT", { dataUrl: "data:text/html;base64,AAAA" }), forPhoto(RECORDED, "front"))).status).toBe(422);
    expect((await photo.PUT(json("PUT", { dataUrl: JPEG }), forPhoto(RECORDED, "back"))).status).toBe(404);
    expect((await photo.DELETE(new Request("https://x.test/", { method: "DELETE" }), forPhoto(RECORDED, "side"))).status).toBe(200);
    expect(h.db.customer_fitting_photos).toHaveLength(0);
  });
});

describe("the photo route for someone who only sees Customers", () => {
  it("shows a photo to a view-only role and to nobody signed out", async () => {
    h.db.customer_fitting_photos = [{ fitting_id: RECORDED, view: "front", data_url: "data:image/webp;base64,V0VCUA==" }];
    signIn("crm-viewer");
    expect((await photo.GET(new Request("https://x.test/"), forPhoto(RECORDED, "front"))).status).toBe(200);
    h.identity = null;
    expect((await photo.GET(new Request("https://x.test/"), forPhoto(RECORDED, "front"))).status).toBe(401);
  });
});
