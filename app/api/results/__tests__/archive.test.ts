import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { db, resetDb, row, type Row } from "./paired-build.fakes";

const h = vi.hoisted(() => ({ staff: null as null | Record<string, unknown>, audit: [] as unknown[] }));

vi.mock("@/lib/supabase/server", async () => {
  const f = await import("./paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});
vi.mock("@/lib/auth/admin", () => ({
  getAdminContext: async () => h.staff,
  requireAdmin: async () => (h.staff ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 })),
}));
vi.mock("@/lib/auth/audit", () => ({
  recordAdminAction: async (input: unknown) => {
    h.audit.push(input);
  },
}));

const { POST } = await import("../archive/route");

const id = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;

const result = (n: number, over: Row = {}): Row => ({
  id: id(n),
  status: null,
  source: "manual",
  payment_intent_id: null,
  created_at: new Date().toISOString(),
  order_id: null,
  topup_paid_at: null,
  authorized_amount: null,
  product_type: "pillow",
  paired_build_id: null,
  archived_at: null,
  ...over,
});

const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/results/archive", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  );

beforeEach(() => {
  h.staff = { userId: "u1", email: "staff@x.test" };
  h.audit = [];
});

describe("POST /api/results/archive", () => {
  it("archives Results nobody needs to act on, and records who did it", async () => {
    resetDb({
      mp_config_responses: [result(1), result(2, { status: "declined" })],
    });
    const res = await post({ ids: [id(1), id(2)], archived: true });
    expect(res.status).toBe(200);
    expect(row("mp_config_responses", id(1))!.archived_at).toEqual(expect.any(String));
    expect(row("mp_config_responses", id(2))!.archived_at).toEqual(expect.any(String));
    expect(h.audit).toHaveLength(2);
    expect(h.audit[0]).toMatchObject({ action: "result.archive", entityType: "mp_config_response" });
  });

  it("brings an archived Result back", async () => {
    resetDb({ mp_config_responses: [result(1, { archived_at: "2026-12-01T00:00:00Z" })] });
    const res = await post({ ids: [id(1)], archived: false });
    expect(res.status).toBe(200);
    expect(row("mp_config_responses", id(1))!.archived_at).toBeNull();
    expect(h.audit[0]).toMatchObject({ action: "result.unarchive", before: { archived_at: "2026-12-01T00:00:00Z" } });
  });

  it("refuses a Result with a live card hold, and archives none of the batch", async () => {
    resetDb({
      mp_config_responses: [
        result(1),
        result(2, { status: "held", source: "online_purchase", payment_intent_id: "pi_live" }),
      ],
    });
    const res = await post({ ids: [id(1), id(2)], archived: true });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/card hold/);
    expect(row("mp_config_responses", id(1))!.archived_at).toBeNull();
    expect(db.log.some((l) => l.op === "update")).toBe(false);
  });

  it("refuses a paid build whose order is not delivered yet, reading the order", async () => {
    resetDb({
      mp_config_responses: [result(1, { status: "captured", order_id: "o1" })],
      orders: [{ id: "o1", status: "shipped", delivered_at: null, needs_attention: false }],
    });
    const res = await post({ ids: [id(1)], archived: true });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Can't archive this result. Its order isn't delivered yet.");
  });

  it("archives a handed-over build once its order is delivered", async () => {
    resetDb({
      mp_config_responses: [result(1, { status: "captured", order_id: "o1" })],
      orders: [{ id: "o1", status: "delivered", delivered_at: "2026-12-01T00:00:00Z", needs_attention: false }],
    });
    expect((await post({ ids: [id(1)], archived: true })).status).toBe(200);
  });

  it("archives more Results than one id list can carry", async () => {
    const many = Array.from({ length: 250 }, (_, i) => result(i + 1));
    resetDb({ mp_config_responses: many });
    const res = await post({ ids: many.map((r) => r.id), archived: true });
    expect(res.status).toBe(200);
    expect(many.every((r) => row("mp_config_responses", r.id)!.archived_at)).toBe(true);
    expect(db.log.filter((l) => l.op === "update")).toHaveLength(3);
  });

  it("says so when a Result no longer exists", async () => {
    resetDb({ mp_config_responses: [result(1)] });
    expect((await post({ ids: [id(1), id(2)], archived: true })).status).toBe(404);
  });

  it("refuses someone without Results access", async () => {
    h.staff = null;
    resetDb({ mp_config_responses: [result(1)] });
    expect((await post({ ids: [id(1)], archived: true })).status).toBe(401);
    expect(row("mp_config_responses", id(1))!.archived_at).toBeNull();
  });

  it("rejects a body that is not a list of Result ids", async () => {
    resetDb({ mp_config_responses: [] });
    expect((await post({ ids: ["not-a-uuid"], archived: true })).status).toBe(400);
    expect((await post({ ids: [], archived: true })).status).toBe(400);
  });
});
