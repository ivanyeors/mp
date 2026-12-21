import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const visuals = await import("@/app/[lang]/settings/product-builder/filling-visuals/route");
const mappings = await import("@/app/[lang]/settings/product-builder/mappings/route");
const dimensions = await import("@/app/[lang]/settings/product-builder/dimensions/route");
const softBody = await import("@/app/[lang]/settings/product-builder/soft-body/route");
const save = await import("../save/route");
const templates = await import("../templates/route");
const unpromoted = await import("../unpromoted/route");

const send = (method: string, body?: unknown) =>
  new NextRequest("https://x.test/en-sg/settings/configure", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
});
const role = (id: string, permissions: string[]) => ({
  id,
  key: id,
  name: id,
  is_system: false,
  grants_all: false,
  permissions,
});

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.db = {
    admin_roles: [role("r-view", ["configure"]), role("r-edit", ["configure", "configure-edit"])],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
    items: [{ id: 1, category: "filling", subtype: "memory-foam", is_active: true }],
    filling_color_overrides: [],
  };
});

describe("Configure: writes check configure-edit", () => {
  it("configure without configure-edit gets 403 on every Configure write, and nothing is written", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    for (const res of [
      await visuals.POST(send("POST", { subtype: "memory-foam", color: "#123456" })),
      await visuals.DELETE(send("DELETE", { subtype: "memory-foam" })),
      await mappings.POST(send("POST", {})),
      await mappings.DELETE(send("DELETE", {})),
      await dimensions.POST(send("POST", {})),
      await dimensions.DELETE(send("DELETE", {})),
      await softBody.POST(send("POST", {})),
      await softBody.DELETE(),
      await save.POST(send("POST", {})),
      await templates.POST(send("POST", {})),
      await templates.DELETE(send("DELETE", {})),
      await unpromoted.POST(send("POST", {})),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "You don't have permission to change this" });
    }
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("configure alone still reads", async () => {
    signIn("viewer");
    const res = await visuals.GET();
    expect(res.status).toBe(200);
    expect((await res.json()).subtypes).toEqual(["memory-foam"]);
  });

  it("configure-edit is served", async () => {
    signIn("editor");
    const res = await visuals.POST(send("POST", { subtype: "memory-foam", color: "#123456" }));
    expect(res.status).toBe(200);
    expect(h.db.filling_color_overrides).toMatchObject([{ subtype: "memory-foam", color: "#123456" }]);
  });
});
