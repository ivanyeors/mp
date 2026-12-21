import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  send: vi.fn(),
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/email", () => ({ getEmailTransport: () => ({ send: h.send }) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const { PATCH } = await import("../[id]/route");
const { GET, POST } = await import("../route");
const { DELETE } = await import("../[id]/route");
const { POST: RESEND } = await import("../[id]/resend-invite/route");

const R = {
  owner: "00000000-0000-4000-8000-0000000000a1",
  admin: "00000000-0000-4000-8000-0000000000a2",
  people: "00000000-0000-4000-8000-0000000000a3",
  orders: "00000000-0000-4000-8000-0000000000a4",
  media: "00000000-0000-4000-8000-0000000000a5",
};

const role = (id: string, key: string, permissions: string[], system = false) => ({
  id,
  key,
  name: key[0].toUpperCase() + key.slice(1),
  description: null,
  is_system: system,
  grants_all: system,
  permissions,
});

const member = (id: string, email: string, roleId: string, over: Record<string, unknown> = {}) => ({
  id,
  email,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
  created_at: "2026-10-01T00:00:00Z",
  ...over,
});

function signIn(id: string) {
  const row = h.db.admin_users.find((m) => m.id === id)!;
  h.identity = { id: row.auth_user_id as string, email: row.email as string };
}

const patch = (id: string, body: unknown) =>
  PATCH(
    new Request(`https://x.test/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

const invite = (body: unknown) =>
  POST(
    new Request("https://x.test/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.send.mockReset().mockResolvedValue({ id: "e1" });
  h.db = {
    admin_roles: [
      role(R.owner, "owner", [], true),
      role(R.admin, "admin", [], true),
      role(R.people, "people", ["users", "users-edit", "orders", "results"]),
      role(R.orders, "orders", ["orders"]),
      role(R.media, "media", ["media", "page-builder"]),
    ],
    admin_users: [
      member("owner1", "owner@x.test", R.owner),
      member("admin1", "admin@x.test", R.admin),
      member("people1", "people@x.test", R.people),
      member("orders1", "orders@x.test", R.orders),
      member("media1", "media@x.test", R.media),
    ],
    admin_audit_log: [],
    mp_staff: [],
    mp_config_responses: [],
  };
});

describe("Members routes: users to read, users-edit to change", () => {
  beforeEach(() => {
    h.db.admin_roles.push(role("00000000-0000-4000-8000-0000000000a8", "viewer", ["users", "orders"]));
    h.db.admin_users.push(
      member("viewer1", "viewer@x.test", "00000000-0000-4000-8000-0000000000a8"),
      member("inv3", "invited@x.test", R.orders, { auth_user_id: null }),
    );
  });
  const call = (fn: typeof DELETE, id: string) =>
    fn(new Request(`https://x.test/api/admin/users/${id}`, { method: "POST" }), { params: Promise.resolve({ id }) });

  it("users without users-edit lists Members, and every change is 403 with nothing written", async () => {
    signIn("viewer1");
    expect((await GET()).status).toBe(200);
    const before = JSON.stringify(h.db.admin_users);
    for (const res of [
      await patch("orders1", { is_active: false }),
      await patch("orders1", { role_id: R.people }),
      await invite({ email: "n@x.test", role_id: R.orders }),
      await call(DELETE, "inv3"),
      await call(RESEND, "inv3"),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "You don't have permission to change this" });
    }
    expect(JSON.stringify(h.db.admin_users)).toBe(before);
    expect(h.db.admin_audit_log).toEqual([]);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("users-edit is served", async () => {
    signIn("people1");
    expect((await patch("orders1", { is_active: false })).status).toBe(200);
  });
});

describe("PATCH /api/admin/users/[id]", () => {
  it("refuses a Member without the users permission", async () => {
    signIn("orders1");
    expect((await patch("media1", { is_active: false })).status).toBe(403);
  });

  it("refuses changing yourself with 400", async () => {
    signIn("owner1");
    const res = await patch("owner1", { is_active: false });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("You can't change your own role or deactivate yourself.");
  });

  it("an Owner may deactivate another Owner while an active Owner remains; an Admin may not", async () => {
    h.db.admin_users.push(member("owner2", "owner2@x.test", R.owner));
    signIn("admin1");
    const refused = await patch("owner2", { is_active: false });
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toBe("Only an Owner can change an Owner.");
    signIn("owner1");
    expect((await patch("owner2", { is_active: false })).status).toBe(200);
  });

  it("refuses an Admin granting Owner, with a readable reason", async () => {
    signIn("admin1");
    const res = await patch("orders1", { role_id: R.owner });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Only an Owner can grant Owner.");
  });

  it("refuses a narrower manager assigning a role beyond their pages, naming no page without users-roles", async () => {
    signIn("people1");
    const res = await patch("orders1", { role_id: R.media });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("You can't give a role with pages you don't have.");
    const holder = await patch("media1", { is_active: false });
    expect(holder.status).toBe(403);
    expect((await holder.json()).error).toBe("You can't change a Member whose role has pages you don't have.");
  });

  it("a narrower manager with users-roles is told which pages", async () => {
    h.db.admin_roles.push(role("00000000-0000-4000-8000-0000000000a7", "lead", ["users", "users-edit", "users-roles", "orders"]));
    h.db.admin_users.push(member("lead2", "lead2@x.test", "00000000-0000-4000-8000-0000000000a7"));
    signIn("lead2");
    const res = await patch("orders1", { role_id: R.media });
    expect((await res.json()).error).toBe("You can't assign a role with pages you don't have: Media, Page Builder.");
    const holder = await patch("media1", { is_active: false });
    expect((await holder.json()).error).toBe("You can't change a Member holding a role with pages you don't have: Media, Page Builder.");
  });

  it("allows a permitted change and audits member.update with before/after", async () => {
    signIn("people1");
    const res = await patch("orders1", { role_id: R.people });
    expect(res.status).toBe(200);
    expect((await res.json()).member).toMatchObject({ id: "orders1", roleId: R.people, status: "active" });
    expect(h.db.admin_audit_log).toHaveLength(1);
    expect(h.db.admin_audit_log[0]).toMatchObject({
      action: "member.update",
      entity_type: "member",
      entity_id: "orders1",
      actor_email: "people@x.test",
      before: { email: "orders@x.test", role: "Orders", status: "active" },
      after: { email: "orders@x.test", role: "People", status: "active" },
    });
  });

  describe("a concurrent change between the check and the write (review finding)", () => {
    it("is not overwritten: 409 when the Member changed after it was read", async () => {
      const roles = h.db.admin_roles;
      let reads = 0;
      Object.defineProperty(h.db, "admin_roles", {
        configurable: true,
        get: () => {
          if (++reads === 2) h.db.admin_users.find((m) => m.id === "orders1")!.role_id = R.admin;
          return roles;
        },
      });
      signIn("people1");
      const res = await patch("orders1", { is_active: false });
      expect(res.status).toBe(409);
      expect(h.db.admin_users.find((m) => m.id === "orders1")).toMatchObject({ role_id: R.admin, is_active: true });
    });

    it("two Owners removing each other at once leave one Owner, not none", async () => {
      h.db.admin_users.push(member("owner2", "owner2@x.test", R.owner));
      const owner2 = h.db.admin_users.find((m) => m.id === "owner2")!;
      let active = true;
      Object.defineProperty(owner2, "is_active", {
        configurable: true,
        enumerable: true,
        get: () => active,
        set: (v: boolean) => {
          active = v;
          if (!v) h.db.admin_users.find((m) => m.id === "owner1")!.role_id = R.admin;
        },
      });
      signIn("owner1");
      const res = await patch("owner2", { is_active: false });
      expect(res.status).toBe(409);
      expect((await res.json()).error).toMatch(/no active Owner/);
      expect(owner2).toMatchObject({ role_id: R.owner, is_active: true });
    });
  });

  it("deactivating and reactivating report the status", async () => {
    signIn("owner1");
    expect((await (await patch("media1", { is_active: false })).json()).member.status).toBe("deactivated");
    expect((await (await patch("media1", { is_active: true })).json()).member.status).toBe("active");
  });

  it("404s an unknown Member and 400s an empty change", async () => {
    signIn("owner1");
    expect((await patch("nobody", { is_active: false })).status).toBe(404);
    expect((await patch("media1", {})).status).toBe(400);
  });
});

describe("/api/admin/users", () => {
  it("GET lists Members with status and roles with member counts", async () => {
    h.db.admin_users.push(member("inv1", "new@x.test", R.orders, { auth_user_id: null }));
    signIn("owner1");
    const body = await (await GET()).json();
    expect(body.members.find((m: { id: string }) => m.id === "inv1").status).toBe("invited");
    expect(body.roles.map((r: { key: string }) => r.key).slice(0, 2)).toEqual(["owner", "admin"]);
    expect(body.roles.find((r: { key: string }) => r.key === "orders").memberCount).toBe(2);
  });

  it("GET without users-roles gives each role's name and answers, never its permissions", async () => {
    signIn("people1");
    const body = await (await GET()).json();
    expect(body.roles.map((r: { key: string }) => r.key)).toEqual(["owner", "admin", "media", "orders", "people"]);
    for (const r of body.roles) expect(Object.keys(r)).not.toContain("permissions");
    const byKey = new Map(body.roles.map((r: { key: string }) => [r.key, r]));
    expect(byKey.get("orders")).toMatchObject({ name: "Orders", assign: { ok: true }, holder: { ok: true }, telegramActions: [] });
    expect(byKey.get("media")).toMatchObject({
      assign: { ok: false, error: "You can't give a role with pages you don't have." },
      holder: { ok: false, error: "You can't change a Member whose role has pages you don't have." },
    });
    expect(byKey.get("owner")).toMatchObject({ assign: { ok: false, error: "Only an Owner can grant Owner." } });
  });

  it("GET with users-roles keeps each role's permissions, alongside the same answers", async () => {
    h.db.admin_roles.push(role("00000000-0000-4000-8000-0000000000a6", "lead", ["users", "users-roles", "orders"]));
    h.db.admin_users.push(member("lead1", "lead@x.test", "00000000-0000-4000-8000-0000000000a6"));
    signIn("lead1");
    const body = await (await GET()).json();
    for (const r of body.roles) expect(Array.isArray(r.permissions)).toBe(true);
    expect(body.roles.find((r: { key: string }) => r.key === "media").permissions).toEqual(["media", "page-builder"]);
    expect(body.roles.find((r: { key: string }) => r.key === "orders").assign).toEqual({ ok: true });
  });

  it("POST invites: Invited row, first profile, email, audit", async () => {
    signIn("people1");
    const res = await invite({ email: "Kai.Lin@X.test", role_id: R.orders });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ emailSent: true, member: { email: "kai.lin@x.test", status: "invited" } });
    expect(h.db.admin_users.at(-1)).toMatchObject({ email: "kai.lin@x.test", role_id: R.orders, invited_by: "people1" });
    expect(h.db.admin_users.at(-1)!.invite_sent_at).toBeTruthy();
    expect(h.db.mp_staff).toEqual([expect.objectContaining({ name: "Kai Lin", admin_user_id: body.member.id })]);
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "kai.lin@x.test", subject: "You're invited to the Mpillow Admin Panel" }),
    );
    expect(h.send.mock.calls[0][0].text).toContain("people@x.test");
    expect(h.db.admin_audit_log.map((r) => r.action)).toEqual(["staff_profile.create", "member.invite"]);
  });

  it("POST uses the given first profile name", async () => {
    signIn("owner1");
    await invite({ email: "x@x.test", role_id: R.orders, profile_name: "Studio iPad" });
    expect(h.db.mp_staff[0]).toMatchObject({ name: "Studio iPad" });
  });

  it("POST keeps the invite when the email fails, and says so", async () => {
    h.send.mockRejectedValue(new Error("smtp down"));
    signIn("owner1");
    const res = await invite({ email: "x@x.test", role_id: R.orders });
    expect(res.status).toBe(201);
    expect((await res.json()).emailSent).toBe(false);
    expect(h.db.admin_users.at(-1)!.invite_sent_at ?? null).toBeNull();
  });

  it("POST refuses a duplicate email with 409 naming the existing state", async () => {
    signIn("owner1");
    const res = await invite({ email: "ORDERS@x.test", role_id: R.orders });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("orders@x.test is already a Member (Active).");
  });

  it("POST refuses a role the inviter may not assign", async () => {
    signIn("people1");
    expect((await invite({ email: "n@x.test", role_id: R.admin })).status).toBe(403);
    signIn("admin1");
    expect((await invite({ email: "n@x.test", role_id: R.owner })).status).toBe(403);
  });
});

describe("resend and revoke", () => {
  const call = (fn: typeof DELETE, id: string) =>
    fn(new Request(`https://x.test/api/admin/users/${id}`, { method: "POST" }), { params: Promise.resolve({ id }) });

  beforeEach(() => {
    h.db.admin_users.push(
      member("inv1", "new@x.test", R.orders, { auth_user_id: null, invite_sent_at: "2026-01-01T00:00:00Z" }),
    );
    h.db.mp_staff.push(
      { id: "p-new", name: "New", admin_user_id: "inv1", archived_at: null },
      { id: "p-used", name: "Used", admin_user_id: "inv1", archived_at: null },
    );
    h.db.mp_config_responses.push({ id: "res1", measured_by_staff_id: "p-used" });
  });

  it("resends, then refuses a second resend inside a minute (429)", async () => {
    signIn("owner1");
    const first = await call(RESEND, "inv1");
    expect(first.status).toBe(200);
    expect(h.send).toHaveBeenCalledOnce();
    expect((await call(RESEND, "inv1")).status).toBe(429);
    expect(h.db.admin_audit_log.map((r) => r.action)).toEqual(["member.invite_resend"]);
  });

  it("refuses resend and revoke for an Active Member", async () => {
    signIn("owner1");
    expect((await call(RESEND, "orders1")).status).toBe(409);
    expect((await call(DELETE, "orders1")).status).toBe(409);
  });

  it("revokes: deletes the Member and unused profiles, archives an attributed one to the revoker", async () => {
    signIn("owner1");
    expect((await call(DELETE, "inv1")).status).toBe(200);
    expect(h.db.admin_users.some((m) => m.id === "inv1")).toBe(false);
    expect(h.db.mp_staff.map((p) => p.id)).toEqual(["p-used"]);
    expect(h.db.mp_staff[0]).toMatchObject({ admin_user_id: "owner1" });
    expect(h.db.mp_staff[0].archived_at).toBeTruthy();
    expect(h.db.admin_audit_log.at(-1)).toMatchObject({
      action: "member.invite_revoke",
      before: { email: "new@x.test", status: "invited" },
      after: { archivedProfilesMovedToRevoker: ["Used"] },
    });
  });

  it("revoking removes the Telegram link of a kept profile: it was the invitee's", async () => {
    h.db.telegram_operators = [
      { id: "l-used", staff_profile_id: "p-used", actions: ["telegram.shop-review-moderate"], telegram_user_id: 777 },
    ];
    signIn("owner1");
    expect((await call(DELETE, "inv1")).status).toBe(200);
    expect(h.db.mp_staff.map((p) => p.id)).toEqual(["p-used"]);
    expect(h.db.telegram_operators).toEqual([]);
  });

  it("does not delete an invitee who signs in while the revoke runs (review finding)", async () => {
    const row = h.db.admin_users.find((m) => m.id === "inv1")!;
    let reads = 0;
    Object.defineProperty(row, "auth_user_id", { get: () => (reads++ === 0 ? null : "auth-late"), configurable: true });
    signIn("owner1");
    const res = await call(DELETE, "inv1");
    expect(res.status).toBe(409);
    expect(h.db.admin_users.some((m) => m.id === "inv1")).toBe(true);
    expect(h.db.mp_staff.filter((p) => p.admin_user_id === "inv1").map((p) => [p.id, p.archived_at])).toEqual([
      ["p-new", null],
      ["p-used", null],
    ]);
  });

  it("refuses a narrower manager revoking an invite for a broader role", async () => {
    h.db.admin_users.push(member("inv2", "big@x.test", R.media, { auth_user_id: null }));
    signIn("people1");
    expect((await call(DELETE, "inv2")).status).toBe(403);
  });
});
