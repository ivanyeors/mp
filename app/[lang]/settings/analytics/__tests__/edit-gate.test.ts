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
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const seo = await import("../seo-actions");
const links = await import("../links-actions");

const ANNOTATION_ID = "00000000-0000-4000-8000-00000000d001";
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
      { id: "r-view", key: "view", name: "View", is_system: false, grants_all: false, permissions: ["analytics"] },
      {
        id: "r-edit",
        key: "edit",
        name: "Edit",
        is_system: false,
        grants_all: false,
        permissions: ["analytics", "analytics-edit"],
      },
    ],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
    seo_annotations: [{ id: ANNOTATION_ID, date: "2026-11-02", label: "Listicle live", category: "seo", url: null }],
    seo_competitors: [{ domain: "rival.sg", label: "Rival", active: true }],
    seo_target_queries: [],
  };
});

describe("Analytics: changes check analytics-edit", () => {
  it("analytics without analytics-edit is refused every change, and nothing is written", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    const attempts = [
      () => seo.createSeoAnnotation({ date: "2026-12-01", label: "Launch", category: "seo", url: "" }),
      () => seo.deleteSeoAnnotation(ANNOTATION_ID),
      () => seo.addTargetQuery("orthopedic pillow"),
      () => seo.removeTargetQuery("orthopedic pillow"),
      () => seo.importAiReports([{ name: "Filters.csv", text: "x" }]),
      () => links.addCompetitor({ domain: "other.sg", label: "" }),
      () => links.removeCompetitor("rival.sg"),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow("You don't have permission to change this");
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("analytics-edit is served", async () => {
    signIn("editor");
    expect(await seo.createSeoAnnotation({ date: "2026-12-01", label: "Launch", category: "seo", url: "" })).toEqual({ ok: true });
    expect(h.db.seo_annotations.map((a) => a.label)).toEqual(["Listicle live", "Launch"]);
    expect(await links.removeCompetitor("rival.sg")).toEqual({ ok: true });
    expect(h.db.seo_competitors).toEqual([]);
  });
});
