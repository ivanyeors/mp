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
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const { POST } = await import("../assist/route");

const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const role = (id: string, permissions: string[]) => ({
  id,
  key: id,
  name: id,
  is_system: false,
  grants_all: false,
  permissions,
});
const member = (id: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: `r-${id}`,
  is_active: true,
  auth_user_id: `auth-${id}`,
});
const save = () =>
  POST(
    new NextRequest("https://x.test/api/mp-config/assist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "new" }),
    }),
  );

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.db = {
    admin_roles: [
      role("r-inventory", ["inventory", "inventory-edit"]),
      role("r-configure-view", ["configure"]),
      role("r-results", ["results", "results-edit"]),
      role("r-configure", ["configure", "configure-edit"]),
    ],
    admin_users: [member("inventory"), member("configure-view"), member("results"), member("configure")],
    filling_templates: [],
  };
});

describe("POST /api/mp-config/assist saves a Filling Template, so it checks configure-edit", () => {
  it.each(["inventory", "configure-view", "results"])("%s gets 403 and nothing is written", async (who) => {
    signIn(who);
    const before = JSON.stringify(h.db);
    expect((await save()).status).toBe(403);
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("configure-edit gets past the guard to the body check", async () => {
    signIn("configure");
    expect((await save()).status).toBe(400);
  });
});
