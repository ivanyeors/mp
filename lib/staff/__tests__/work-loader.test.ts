import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ db: {} as FakeDb, reads: [] as string[] }));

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

const { staffWorkResults, staffWorkSummary } = await import("@/lib/staff/work");

const ROLE = "11111111-1111-4111-8111-111111111111";
const STUDIO = "22222222-2222-4222-8222-222222222222";
const AMY = "33333333-3333-4333-8333-333333333333";
const BEN = "44444444-4444-4444-8444-444444444444";
const R1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const R2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const R3 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const RANGE = { from: "2026-12-01", to: "2026-12-31" };

const audit = (action: string, entityId: string, createdAt: string, over: Record<string, unknown> = {}) => ({
  id: `log-${Math.random()}`,
  actor_id: "auth-studio",
  actor_email: "studio@example.com",
  actor_profile_id: AMY,
  action,
  entity_type: "mp_config_response",
  entity_id: entityId,
  created_at: createdAt,
  before: { neckToBack: "secret-before" },
  after: { changed: ["neckToBack"], health: "secret-after" },
  ...over,
});

beforeEach(() => {
  h.reads = [];
  h.db = {
    admin_roles: [{ id: ROLE, key: "fulfilment", name: "Fulfilment", grants_all: false, permissions: ["results"] }],
    admin_users: [{ id: STUDIO, email: "studio@example.com", auth_user_id: "auth-studio", is_active: true, role_id: ROLE }],
    mp_staff: [
      { id: AMY, name: "Amy", admin_user_id: STUDIO, created_at: "2026-10-04T00:00:00.000Z", archived_at: null },
      { id: BEN, name: "Ben", admin_user_id: STUDIO, created_at: "2026-10-04T00:00:00.000Z", archived_at: null },
    ],
    mp_config_responses: [
      {
        id: R1,
        created_at: "2026-11-02T02:00:00.000Z",
        status: "awaiting_payment",
        source: "staff_assisted",
        payment_intent_id: null,
        order_id: "order-1",
        paired_build_id: R1,
        reordered_from: null,
        measured_by_staff_id: null,
        assisted_by_admin_id: null,
        customer_email: "grace@example.com",
        customer_name: "Grace Tan",
        data: { name: "Grace Tan", neckToBack: "secret-answer" },
      },
      {
        id: R2,
        created_at: "2026-11-02T02:00:00.000Z",
        status: "awaiting_payment",
        order_id: "order-1",
        paired_build_id: R1,
        reordered_from: null,
        measured_by_staff_id: null,
        assisted_by_admin_id: null,
        customer_email: "grace@example.com",
        customer_name: "Grace Tan",
      },
      {
        id: R3,
        created_at: "2026-12-03T02:00:00.000Z",
        status: "held",
        source: "online_purchase",
        payment_intent_id: "pi_3",
        paired_build_id: null,
        reordered_from: null,
        measured_by_staff_id: BEN,
        assisted_by_admin_id: null,
        customer_email: "marcus@example.com",
        customer_name: "Marcus Lim",
      },
    ],
    orders: [{ id: "order-1", status: "pending", paid_at: null, delivered_at: null, needs_attention: false }],
    order_payment_links: [{ order_id: "order-1", last_sent_at: "2026-12-04T02:00:00.000Z", expires_at: "2099-01-30T02:00:00.000Z" }],
    admin_audit_log: [
      audit("result.cancel", R1, "2026-10-01T02:00:00.000Z"),
      audit("result.request_payment", R1, "2026-12-04T02:00:00.000Z"),
      audit("result.request_payment", R2, "2026-12-04T02:00:00.040Z"),
      audit("result.measurements_edit", R1, "2026-12-05T02:00:00.000Z"),
      audit("result.customer_link", R1, "2026-12-06T02:00:00.000Z", { entity_type: "result" }),
      audit("order.staff_create_from_result", "order-1", "2026-12-06T03:00:00.000Z", { entity_type: "order" }),
      audit("result.assign", R1, "2027-01-02T02:00:00.000Z"),
    ],
  };
});

describe("staffWorkSummary", () => {
  it("reads the range's Result rows of both entity types and dates the recording from its first new action", async () => {
    const s = await staffWorkSummary({ range: RANGE, scope: "all" });
    expect(s.recordedSince).toBe("2026-12-04");
    expect(s.logins).toHaveLength(1);
    expect(s.logins[0]!.profiles.find((p) => p.name === "Amy")).toMatchObject({
      results: 1,
      counts: { measured: 0, built: 0, payment: 1, other: 1 },
    });
    expect(s.logins[0]!.profiles.find((p) => p.name === "Ben")).toMatchObject({ results: 1, counts: { measured: 1, built: 0, payment: 0, other: 0 } });
    expect(JSON.stringify(s)).not.toMatch(/secret/);
  });

  it("counts Measured by on a Result made after the first new action when no Measured by row exists for it at any time", async () => {
    const R4 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
    const R5 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5";
    const measured = { status: "held", paired_build_id: null, reordered_from: null, measured_by_staff_id: BEN, assisted_by_admin_id: null };
    h.db.mp_config_responses!.push(
      { id: R4, created_at: "2026-12-10T02:00:00.000Z", ...measured },
      { id: R5, created_at: "2026-12-11T02:00:00.000Z", ...measured },
    );
    h.db.admin_audit_log!.push(audit("result.measured_by_set", R5, "2027-01-03T02:00:00.000Z"));
    const s = await staffWorkSummary({ range: RANGE, scope: "all" });
    expect(s.recordedSince).toBe("2026-12-04");
    expect(s.logins[0]!.profiles.find((p) => p.name === "Ben")).toMatchObject({ results: 2, counts: { measured: 2, built: 0, payment: 0, other: 0 } });
    expect(s.totals.measuredByStaff).toBe(2);
  });

  it("credits the original Measured by of a Result changed after its dates, read from the earliest change row", async () => {
    const R6 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6";
    const R7 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7";
    const made = { status: "held", paired_build_id: null, reordered_from: null, measured_by_staff_id: AMY, assisted_by_admin_id: null };
    h.db.mp_config_responses!.push(
      { id: R6, created_at: "2026-12-10T02:00:00.000Z", ...made },
      { id: R7, created_at: "2026-12-11T02:00:00.000Z", ...made },
    );
    const staff = (id: string) => ({ measured_by_type: "staff", measured_by_staff_id: id });
    h.db.admin_audit_log!.push(
      audit("result.measured_by_change", R6, "2026-12-22T02:00:00.000Z", { before: staff(AMY), after: staff(AMY) }),
      audit("result.measured_by_change", R6, "2026-12-20T02:00:00.000Z", { before: staff(BEN), after: staff(AMY) }),
      audit("result.measured_by_set", R7, "2027-01-04T02:00:00.000Z", { before: null, after: staff(AMY) }),
      audit("result.measured_by_change", R7, "2027-01-05T02:00:00.000Z", { before: staff(BEN), after: staff(AMY) }),
    );
    const s = await staffWorkSummary({ range: { from: "2026-12-01", to: "2026-12-15" }, scope: "all" });
    const profiles = s.logins[0]!.profiles;
    expect(profiles.find((p) => p.name === "Ben")).toMatchObject({ results: 2, counts: { measured: 2, built: 0, payment: 0, other: 0 } });
    expect(profiles.find((p) => p.name === "Amy")!.counts.measured).toBe(0);
    expect(s.totals.measuredByStaff).toBe(2);
    expect(JSON.stringify(s)).not.toMatch(/measured_by_type|secret/);
    const ben = await staffWorkResults({ range: { from: "2026-12-01", to: "2026-12-15" }, who: { memberId: STUDIO, profileId: BEN }, kind: "measured", cursor: null });
    expect(ben.rows.map((r) => [r.resultId, r.actions])).toEqual([
      [R6, [{ label: "Measured", at: "2026-12-10T02:00:00.000Z", fromMeasuredBy: true }]],
      [R3, [{ label: "Measured", at: "2026-12-03T02:00:00.000Z", fromMeasuredBy: true }]],
    ]);
  });

  it("has no recording date before any new action was written", async () => {
    h.db.admin_audit_log = h.db.admin_audit_log!.filter((r) => r.action === "result.cancel");
    expect((await staffWorkSummary({ range: RANGE, scope: "all" })).recordedSince).toBeNull();
  });

  it("refuses a role that does not exist before reading any Staff work", async () => {
    await expect(staffWorkSummary({ range: RANGE, scope: "55555555-5555-4555-8555-555555555555" })).rejects.toThrow("Unknown role");
    expect(h.reads).not.toContain("admin_audit_log");
  });
});

describe("staffWorkResults", () => {
  it("lists the profile's Results with customer, Results bucket and plain-words actions, never a snapshot", async () => {
    const page = await staffWorkResults({ range: RANGE, who: { memberId: STUDIO, profileId: AMY }, kind: "all", cursor: null });
    expect(page.rows).toEqual([
      {
        resultId: R1,
        exists: true,
        customerName: "Grace Tan",
        customerEmail: "grace@example.com",
        paired: true,
        reorder: false,
        status: "Waiting on customer",
        kinds: ["payment", "other"],
        actions: [
          { label: "Linked a customer", at: "2026-12-06T02:00:00.000Z" },
          { label: "Edited the measurements", at: "2026-12-05T02:00:00.000Z" },
          { label: "Requested payment", at: "2026-12-04T02:00:00.000Z" },
        ],
        latestAt: "2026-12-06T02:00:00.000Z",
      },
    ]);
    expect(page.who).toMatchObject({ name: "Amy", email: "studio@example.com", roleName: "Fulfilment", shared: true });
    expect(JSON.stringify(page)).not.toMatch(/secret/);
  });
});
