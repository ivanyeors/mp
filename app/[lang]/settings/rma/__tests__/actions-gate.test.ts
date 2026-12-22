import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const RMA = "0c0c0c0c-0000-4000-8000-000000000001";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  transition: vi.fn(async () => ({ ok: true as const })),
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: vi.fn() }));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn() }));
vi.mock("@/lib/rma/transition", () => ({ applyRmaTransition: h.transition }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const actions = await import("../actions");

const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({ id, email: `${id}@x.test`, role_id: roleId, is_active: true, auth_user_id: `auth-${id}` });
const role = (id: string, permissions: string[]) => ({ id, key: id, name: id, is_system: false, grants_all: false, permissions });

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.transition.mockClear();
  h.db = {
    admin_roles: [role("r-view", ["returns"]), role("r-edit", ["returns", "returns-edit"])],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
    rma_requests: [{ id: RMA, status: "requested", resolution: "exchange", admin_note: "Kept" }],
  };
});

const WRITES: [string, () => Promise<unknown>][] = [
  ["approve", () => actions.approveRma(RMA)],
  ["reject", () => actions.rejectRma(RMA, "Worn")],
  ["send instructions", () => actions.sendInstructions(RMA)],
  ["mark received", () => actions.markReceived(RMA)],
  ["complete", () => actions.completeReturn(RMA, "TN1", "")],
  ["save the note", () => actions.saveAdminNote(RMA, "Changed")],
];

describe("Returns / RMA: writes check returns-edit", () => {
  it.each(WRITES)("returns without returns-edit is refused to %s, and nothing changes", async (_what, write) => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    await expect(write()).rejects.toThrow("You don't have permission to change this");
    expect(h.transition).not.toHaveBeenCalled();
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it.each(WRITES)("returns-edit can %s", async (_what, write) => {
    signIn("editor");
    await expect(write()).resolves.toBeTruthy();
  });

  it("returns-edit saves the note", async () => {
    signIn("editor");
    await actions.saveAdminNote(RMA, "Changed");
    expect(h.db.rma_requests[0]!.admin_note).toBe("Changed");
  });
});
