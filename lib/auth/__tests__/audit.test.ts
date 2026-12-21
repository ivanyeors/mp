import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  cookie: undefined as string | undefined,
  failInsert: false,
  failProfiles: false,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "mp_working_as" && h.cookie ? { value: h.cookie } : undefined) }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          if (table === "mp_staff" && h.failProfiles) throw new Error("mp_staff is unreachable");
          const q = client.from(table);
          if (table !== "admin_audit_log" || !h.failInsert) return q;
          return { ...q, insert: () => Promise.resolve({ data: null, error: { message: "insert refused" } }) };
        },
      };
    },
  };
});

const { adminActionRecorded, recordAdminAction } = await import("@/lib/auth/audit");

const SOLO = "11111111-1111-4111-8111-111111111111";
const JESS = "22222222-2222-4222-8222-222222222222";
const KAI = "33333333-3333-4333-8333-333333333333";
const OLD = "44444444-4444-4444-8444-444444444444";

const personal = { userId: "auth-solo", email: "solo@x.test", memberId: "m-solo" };
const shared = { userId: "auth-studio", email: "studio@x.test", memberId: "m-studio" };

const rows = () => h.db.admin_audit_log;

beforeEach(() => {
  h.cookie = undefined;
  h.failInsert = false;
  h.failProfiles = false;
  h.db = {
    mp_staff: [
      { id: SOLO, name: "Solo", admin_user_id: "m-solo", archived_at: null },
      { id: OLD, name: "Old", admin_user_id: "m-solo", archived_at: "2026-01-01T00:00:00Z" },
      { id: JESS, name: "Jess", admin_user_id: "m-studio", archived_at: null },
      { id: KAI, name: "Kai Lin", admin_user_id: "m-studio", archived_at: null },
    ],
    admin_audit_log: [],
  };
});

describe("the Audit Log names the Staff profile who acted", () => {
  it("a personal login with no cookie is named by its one live profile", async () => {
    await recordAdminAction({ actor: personal, action: "x.one", entityType: "x", entityId: "e1" });
    expect(rows()).toEqual([
      expect.objectContaining({
        actor_id: "auth-solo",
        actor_email: "solo@x.test",
        actor_profile_id: SOLO,
        action: "x.one",
        entity_type: "x",
        entity_id: "e1",
      }),
    ]);
  });

  it("a shared login where nobody picked names no profile", async () => {
    await recordAdminAction({ actor: shared, action: "x.two", entityType: "x" });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.actor_profile_id ?? null).toBeNull();
    expect(rows()[0]).toMatchObject({ actor_id: "auth-studio", actor_email: "studio@x.test" });
  });

  it("a shared login with a valid working-as cookie names that profile", async () => {
    h.cookie = KAI;
    await recordAdminAction({ actor: shared, action: "x.three", entityType: "x" });
    expect(rows()[0]).toMatchObject({ actor_profile_id: KAI });
  });

  it("a cookie naming another login's profile is ignored, and the personal login keeps its own", async () => {
    h.cookie = JESS;
    await recordAdminAction({ actor: personal, action: "x.four", entityType: "x" });
    expect(rows()[0]).toMatchObject({ actor_profile_id: SOLO });
  });

  it("an actor without a member id, or no actor, names no profile", async () => {
    await recordAdminAction({ actor: { userId: "auth-solo", email: "solo@x.test" }, action: "x.five", entityType: "x" });
    await recordAdminAction({ actor: null, action: "x.six", entityType: "x" });
    expect(rows().map((r) => r.actor_profile_id ?? null)).toEqual([null, null]);
    expect(rows()[1]).toMatchObject({ actor_id: null, actor_email: null });
  });
});

describe("recording is best-effort", () => {
  it("a profile lookup that fails still writes the row, without a profile", async () => {
    h.failProfiles = true;
    expect(await adminActionRecorded({ actor: personal, action: "x.seven", entityType: "x" })).toBe(true);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.actor_profile_id ?? null).toBeNull();
  });

  it("a refused insert answers false and never throws", async () => {
    h.failInsert = true;
    await expect(adminActionRecorded({ actor: personal, action: "x.eight", entityType: "x" })).resolves.toBe(false);
    await expect(recordAdminAction({ actor: personal, action: "x.eight", entityType: "x" })).resolves.toBeUndefined();
  });
});
