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
            const at = list.findIndex((r) => r.customer_id === row.customer_id);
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

const route = await import("../[id]/bolster/route");

const CUSTOMER = "aaaaaaaa-0000-4000-8000-000000000001";
const role = (id: string, permissions: string[], grantsAll = false) => ({ id, key: id, name: id, grants_all: grantsAll, permissions });
const signIn = (roleId: string) => {
  h.identity = { id: `auth-${roleId}`, email: `${roleId}@x.test` };
  h.db.admin_users = [
    { id: `m-${roleId}`, email: `${roleId}@x.test`, role_id: roleId, is_active: true, auth_user_id: `auth-${roleId}` },
  ];
};
const ctx = { params: Promise.resolve({ id: CUSTOMER }) };
const put = (body: unknown) =>
  route.PUT(new Request("https://x.test/", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), ctx);
const del = () => route.DELETE(new Request("https://x.test/", { method: "DELETE" }), ctx);
const template = (id: number, name: string, kind: string, key: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  key,
  kind,
  role: "filling",
  is_active: true,
  ...over,
});

beforeEach(() => {
  h.audit.mockReset();
  h.db = {
    admin_roles: [
      role("owner", [], true),
      role("crm-fitter", ["customers", "customers-edit", "customer-fittings"]),
      role("crm-editor", ["customers", "customers-edit"]),
    ],
    admin_users: [],
    mp_staff: [{ id: "p-mei", name: "Mei" }],
    customers: [{ id: CUSTOMER }],
    bom_templates: [
      template(90, "Bolster Soft", "bolster", "medium"),
      template(91, "Bolster Old", "bolster", "long", { is_active: false }),
      template(57, "Type-12", "pillow", "L"),
    ],
    bom_template_keys: [
      { template_id: 90, key: "medium" },
      { template_id: 90, key: "long" },
    ],
    bolster_template_placements: [
      { template_id: 90, slot: 1, item_id: 70 },
      { template_id: 90, slot: 2, item_id: 70 },
      { template_id: 90, slot: 3, item_id: 71 },
    ],
    items: [
      { id: 70, name: "6D M", subtype: "6D", size: "M", category: "filling" },
      { id: 71, name: "3D M", subtype: "3D", size: "M", category: "filling" },
    ],
    customer_bolsters: [],
  };
});

describe("a role with customers-edit but not customer-fittings", () => {
  it("cannot link or unlink an Mbolster", async () => {
    signIn("crm-editor");
    expect((await put({ length: "medium", fillingTemplateId: 90 })).status).toBe(403);
    expect((await del()).status).toBe(403);
    expect(h.db.customer_bolsters).toHaveLength(0);
  });
});

describe.each(["crm-fitter", "owner"])("a role with customer-fittings (%s)", (roleId) => {
  beforeEach(() => signIn(roleId));

  it("links a length and a Mbolster Filling Template, and reads its contents back", async () => {
    const res = await put({ length: "long", fillingTemplateId: 90 });
    expect(res.status).toBe(200);
    const { bolster } = await res.json();
    expect(bolster.link).toMatchObject({
      length: "long",
      template: { id: 90, name: "Bolster Soft", keys: ["medium", "long"] },
      linkedBy: "Mei",
    });
    expect(bolster.link.contents.map((c: { count: number }) => c.count)).toEqual([2, 1]);
    expect(bolster.templates.map((t: { id: number }) => t.id)).toEqual([90]);
    expect(h.db.customer_bolsters).toEqual([
      expect.objectContaining({ customer_id: CUSTOMER, bolster_length: "long", filling_template_id: 90, linked_by_profile_id: "p-mei" }),
    ]);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "customer_bolster.link", entityId: CUSTOMER }));
  });

  it("links a length alone, and removes the link", async () => {
    expect((await (await put({ length: "short", fillingTemplateId: null })).json()).bolster.link).toMatchObject({
      length: "short",
      template: null,
      contents: [],
    });
    expect((await (await del()).json()).bolster.link).toBeNull();
    expect(h.db.customer_bolsters).toHaveLength(0);
  });

  it("refuses a pillow template, an inactive one and an unknown length", async () => {
    expect((await put({ length: "medium", fillingTemplateId: 57 })).status).toBe(400);
    expect((await put({ length: "medium", fillingTemplateId: 91 })).status).toBe(400);
    expect((await put({ length: "XL", fillingTemplateId: null })).status).toBe(400);
    expect(h.db.customer_bolsters).toHaveLength(0);
  });
});
