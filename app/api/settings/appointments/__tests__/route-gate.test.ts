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

const { PUT } = await import("../route");
const { PATCH: PATCH_LOCATION } = await import("../locations/route");
const { POST: ADD_BLOCK, DELETE: REMOVE_BLOCK } = await import("../blocks/route");

const send = (url: string, method: string, body?: unknown) =>
  new Request(`https://x.test${url}`, {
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

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.db = {
    admin_roles: [
      { id: "r-view", key: "view", name: "View", is_system: false, grants_all: false, permissions: ["appointments"] },
      {
        id: "r-edit",
        key: "edit",
        name: "Edit",
        is_system: false,
        grants_all: false,
        permissions: ["appointments", "appointments-edit"],
      },
    ],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
    site_settings: [{ key: "appointments_venue", value: "Sin Ming studio" }],
  };
});

describe("Appointments: writes check appointments-edit", () => {
  it("appointments without appointments-edit gets 403 on settings, locations and blocks, and nothing is written", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    for (const res of [
      await PUT(send("/api/settings/appointments", "PUT", { venue: "Elsewhere" })),
      await PATCH_LOCATION(send("/api/settings/appointments/locations", "PATCH", { id: "loc1", bookable: false })),
      await ADD_BLOCK(send("/api/settings/appointments/blocks", "POST", { start: "2026-12-22T02:00:00Z", end: "2026-12-22T03:00:00Z" })),
      await REMOVE_BLOCK(send("/api/settings/appointments/blocks?id=evt1", "DELETE")),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "You don't have permission to change this" });
    }
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("appointments-edit is served", async () => {
    signIn("editor");
    const res = await PUT(send("/api/settings/appointments", "PUT", { venue: "Elsewhere" }));
    expect(res.status).toBe(200);
    expect((await res.json()).settings.venue).toBe("Elsewhere");
  });
});
