import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  reads: [] as string[],
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          h.reads.push(table);
          return client.from(table);
        },
      };
    },
  };
});

const { loadStaffWorkResults, loadStaffWorkSummary } = await import("@/app/[lang]/settings/users/staff-work-actions");

const OWNER = "10000000-0000-4000-8000-000000000001";
const ADMIN = "10000000-0000-4000-8000-000000000002";
const ROLES_AND_RESULTS = "10000000-0000-4000-8000-000000000003";
const WITH_STAFF_WORK = "10000000-0000-4000-8000-000000000004";
const MEMBER = "20000000-0000-4000-8000-000000000001";
const AMY = "30000000-0000-4000-8000-000000000001";
const RESULT = "40000000-0000-4000-8000-000000000001";

const role = (id: string, key: string, permissions: string[], grantsAll = false) => ({
  id,
  key,
  name: key,
  is_system: grantsAll,
  grants_all: grantsAll,
  permissions,
});

function signedInAs(roleId: string) {
  h.identity = { id: "auth-1", email: "person@example.com" };
  h.db.admin_users = [{ id: MEMBER, email: "person@example.com", role_id: roleId, is_active: true, auth_user_id: "auth-1" }];
}

const RANGE = { from: "2026-12-01", to: "2026-12-30" };
const SUMMARY = { ...RANGE, scope: "all" };
const RESULTS = { ...RANGE, who: { memberId: MEMBER, profileId: AMY } };

const staffWorkReads = () => h.reads.filter((t) => t === "admin_audit_log" || t === "mp_config_responses" || t === "mp_staff");

beforeEach(() => {
  h.identity = null;
  h.reads = [];
  h.db = {
    admin_users: [],
    admin_roles: [
      role(OWNER, "owner", [], true),
      role(ADMIN, "admin", [], true),
      role(ROLES_AND_RESULTS, "roles-reader", ["users", "users-roles", "users-roles-edit", "results"]),
      role(WITH_STAFF_WORK, "staff-work-reader", ["users", "users-roles", "results", "users-staff-work"]),
    ],
    mp_staff: [{ id: AMY, name: "Amy", admin_user_id: MEMBER, archived_at: null }],
    mp_config_responses: [
      { id: RESULT, created_at: "2026-11-02T02:00:00.000Z", status: "held", customer_name: "Grace Tan", customer_email: "grace@example.com" },
    ],
    admin_audit_log: [
      {
        id: "log-1",
        actor_id: "auth-1",
        actor_email: "person@example.com",
        actor_profile_id: AMY,
        action: "result.assign",
        entity_type: "mp_config_response",
        entity_id: RESULT,
        created_at: "2026-12-05T02:00:00.000Z",
      },
    ],
  };
});

describe("Staff work server actions", () => {
  it("refuse a custom role with Roles and Results but not Staff work, before reading any Staff work", async () => {
    signedInAs(ROLES_AND_RESULTS);
    await expect(loadStaffWorkSummary(SUMMARY)).rejects.toThrow("You don't have permission to change this");
    await expect(loadStaffWorkResults(RESULTS)).rejects.toThrow("You don't have permission to change this");
    await expect(loadStaffWorkSummary({ from: "bad", to: "bad", scope: "nope" })).rejects.toThrow("You don't have permission to change this");
    expect(staffWorkReads()).toEqual([]);
  });

  it("refuse when nobody is signed in", async () => {
    await expect(loadStaffWorkSummary(SUMMARY)).rejects.toThrow("Unauthorized");
    await expect(loadStaffWorkResults(RESULTS)).rejects.toThrow("Unauthorized");
    expect(staffWorkReads()).toEqual([]);
  });

  it.each([
    ["Owner", OWNER],
    ["Admin", ADMIN],
    ["a custom role ticked for Staff work", WITH_STAFF_WORK],
  ])("serve %s", async (_name, roleId) => {
    signedInAs(roleId);
    const summary = await loadStaffWorkSummary(SUMMARY);
    expect(summary.logins[0]!.profiles).toEqual([
      expect.objectContaining({ profileId: AMY, name: "Amy", results: 1, counts: { measured: 0, built: 1, payment: 0, other: 0 } }),
    ]);
    const page = await loadStaffWorkResults(RESULTS);
    expect(page.rows).toEqual([
      expect.objectContaining({ resultId: RESULT, customerName: "Grace Tan", actions: [{ label: "Saved the build", at: "2026-12-05T02:00:00.000Z" }] }),
    ]);
  });

  it.each([
    ["a date that is not yyyy-MM-dd", { ...SUMMARY, from: "1 Dec 2026" }],
    ["a day that does not exist", { ...SUMMARY, to: "2026-11-31" }],
    ["a range longer than 366 days", { ...SUMMARY, from: "2025-12-01" }],
    ["to before from", { ...SUMMARY, from: "2026-12-31" }],
    ["a scope that is not a role id", { ...SUMMARY, scope: "fulfilment" }],
    ["a role id that does not exist", { ...SUMMARY, scope: "50000000-0000-4000-8000-000000000009" }],
  ])("refuse the summary for %s", async (_name, input) => {
    signedInAs(OWNER);
    await expect(loadStaffWorkSummary(input)).rejects.toThrow();
  });

  it.each([
    ["no profile selector", { ...RANGE }],
    ["a profile id that is not a uuid", { ...RANGE, who: { memberId: MEMBER, profileId: "amy" } }],
    ["an extra key on the selector", { ...RANGE, who: { memberId: MEMBER, profileId: null, nobodyChosen: true } }],
    ["a profile on another login", { ...RANGE, who: { memberId: "20000000-0000-4000-8000-000000000009", profileId: AMY } }],
    ["a Kind that does not exist", { ...RESULTS, kind: "sold" }],
    ["a cursor it did not give", { ...RESULTS, cursor: "page-2" }],
  ])("refuse the Results for %s", async (_name, input) => {
    signedInAs(OWNER);
    await expect(loadStaffWorkResults(input as Parameters<typeof loadStaffWorkResults>[0])).rejects.toThrow();
  });

  it("accept the Nobody chosen selector", async () => {
    signedInAs(OWNER);
    const page = await loadStaffWorkResults({ ...RANGE, who: { memberId: MEMBER, profileId: null } });
    expect(page.who).toMatchObject({ memberId: MEMBER, profileId: null });
  });
});
