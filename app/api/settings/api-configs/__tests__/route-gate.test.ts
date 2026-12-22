import { beforeEach, describe, expect, it, vi } from "vitest";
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

const { POST, PATCH, DELETE } = await import("../route");

const CONFIG_ID = "00000000-0000-4000-8000-00000000c001";
const send = (method: string, body: unknown) =>
  new Request("https://x.test/api/settings/api-configs", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
});

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.db = {
    admin_roles: [
      { id: "r-view", key: "view", name: "View", is_system: false, grants_all: false, permissions: ["api-configs"] },
      {
        id: "r-edit",
        key: "edit",
        name: "Edit",
        is_system: false,
        grants_all: false,
        permissions: ["api-configs", "api-configs-edit"],
      },
    ],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
    api_configs: [{ id: CONFIG_ID, name: "Easyship", slug: "easyship", base_url: "https://api.example.test", api_key: "k", config: {}, is_active: true }],
  };
});

describe("General: API config writes check api-configs-edit", () => {
  it("api-configs without api-configs-edit gets 403 on create, change and delete, and nothing is written", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db.api_configs);
    for (const res of [
      await POST(send("POST", { name: "New", slug: "new", base_url: "https://n.example.test" })),
      await PATCH(send("PATCH", { id: CONFIG_ID, name: "Renamed" })),
      await DELETE(send("DELETE", { id: CONFIG_ID })),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "You don't have permission to change this" });
    }
    expect(JSON.stringify(h.db.api_configs)).toBe(before);
  });

  it("api-configs-edit is served", async () => {
    signIn("editor");
    const res = await POST(send("POST", { name: "New", slug: "new", base_url: "https://n.example.test" }));
    expect(res.status).toBe(201);
    expect(h.db.api_configs.map((r) => r.slug)).toEqual(["easyship", "new"]);
  });
});
