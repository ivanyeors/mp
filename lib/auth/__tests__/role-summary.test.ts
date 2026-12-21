import { describe, expect, it } from "vitest";
import type { RoleRow } from "@/lib/auth/members";
import { ADMIN_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import { canUpdateMember, decideMemberUpdate, type MemberChange, type PolicyActor, type PolicyRole } from "@/lib/auth/role-policy";
import { directoryRoles, hasGrants, summarizeRole, type RoleSummary } from "@/lib/auth/role-summary";
import { TELEGRAM_ACTIONS } from "@/lib/telegram/roles";

const role = (id: string, key: string, permissions: string[], system = false): RoleRow => ({
  id,
  key,
  name: key[0].toUpperCase() + key.slice(1),
  description: `${key} role`,
  is_system: system,
  grants_all: system,
  permissions,
  memberCount: 1,
});

const ROLES = [
  role("r-owner", "owner", [], true),
  role("r-admin", "admin", [], true),
  role("r-people", "people", ["users", "users-edit", "orders", "telegram.shop-review-reply"]),
  role("r-orders", "orders", ["orders"]),
  role("r-media", "media", ["media", "page-builder"]),
];

const actor = (memberId: string, permissions: readonly Permission[], owner = false, all = owner): PolicyActor => ({
  memberId,
  isOwner: owner,
  grantsAll: all,
  permissions: new Set(all ? ADMIN_PERMISSIONS : permissions),
});

const ACTORS = [
  actor("m-owner", [], true),
  actor("m-admin", [], false, true),
  actor("m-people", ["users", "users-edit", "orders", "telegram.shop-review-reply"]),
  actor("m-lead", ["users", "users-roles", "orders", "media", "page-builder"]),
];

const TARGETS = ROLES.flatMap((r) => [true, false].map((isActive) => ({ id: `t-${r.key}-${isActive}`, roleId: r.id, isActive })));
const CHANGES: MemberChange[] = [{}, { isActive: false }, { isActive: true }, ...ROLES.map((r) => ({ roleId: r.id })), { roleId: "gone" }];

describe("role summaries: what Members, Staff profiles and Telegram get", () => {
  it("a summary carries no permissions, only the role's name and the policy's answers", () => {
    const summary = summarizeRole(ACTORS[2], ROLES[4]);
    expect(Object.keys(summary).sort()).toEqual(["assign", "grants_all", "holder", "id", "key", "name", "telegramActions"]);
    expect(summary.assign).toEqual({ ok: false, status: 403, error: "You can't give a role with pages you don't have." });
    expect(summarizeRole(ACTORS[3], ROLES[2]).assign).toEqual({
      ok: false,
      status: 403,
      error: "You can't assign a role with pages you don't have: Users & permissions: make changes, Reply to shop reviews.",
    });
  });

  it("the Telegram actions a role allows: every one for a role with every page", () => {
    expect(summarizeRole(ACTORS[0], ROLES[0]).telegramActions).toEqual(TELEGRAM_ACTIONS);
    expect(summarizeRole(ACTORS[0], ROLES[2]).telegramActions).toEqual(["telegram.shop-review-reply"]);
    expect(summarizeRole(ACTORS[0], ROLES[3]).telegramActions).toEqual([]);
  });

  it("permissions come along only for an actor who sees the Roles tab", () => {
    expect(directoryRoles(ACTORS[2], ROLES).some(hasGrants)).toBe(false);
    for (const r of directoryRoles(ACTORS[2], ROLES)) expect(Object.keys(r)).not.toContain("permissions");
    const lead = directoryRoles(ACTORS[3], ROLES);
    expect(lead.every(hasGrants)).toBe(true);
    expect(lead.find((r) => r.id === "r-media")).toMatchObject({ permissions: ["media", "page-builder"], description: "media role" });
  });

  it("answers sent over the wire decide every Member change exactly as canUpdateMember does", () => {
    const policyRoles = new Map<string, PolicyRole>(ROLES.map((r) => [r.id, r]));
    let compared = 0;
    for (const a of ACTORS) {
      const wire = JSON.parse(JSON.stringify(directoryRoles(a, ROLES))) as RoleSummary[];
      const answers = new Map(wire.map((r) => [r.id, r]));
      for (const target of [...TARGETS, { id: a.memberId, roleId: "r-orders", isActive: true }, { id: "t-x", roleId: "gone", isActive: true }]) {
        for (const change of CHANGES) {
          for (const owners of [1, 2]) {
            expect(decideMemberUpdate(a, target, change, answers, owners)).toEqual(canUpdateMember(a, target, change, policyRoles, owners));
            compared++;
          }
        }
      }
    }
    expect(compared).toBe(4 * 12 * 9 * 2);
  });
});
