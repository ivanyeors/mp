import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  failAudit: false,
  submit: vi.fn(),
  create: vi.fn(),
  send: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async () => null),
  getAdminContext: vi.fn(async () => ({ userId: "auth-solo", email: "solo@mpillow.test", memberId: "m-solo" })),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          const q = client.from(table);
          if (table !== "admin_audit_log" || !h.failAudit) return q;
          return { ...q, insert: () => Promise.resolve({ data: null, error: { message: "insert refused" } }) };
        },
      };
    },
  };
});
vi.mock("@/app/api/results/hold/submit", async (orig) => ({
  ...(await orig<typeof import("@/app/api/results/hold/submit")>()),
  submitResult: h.submit,
}));
vi.mock("@/lib/staff-orders/from-result", () => ({ createOrderFromResult: h.create }));
vi.mock("@/lib/staff-orders/send", () => ({ sendPaymentRequest: h.send }));

const { POST } = await import("@/app/api/staff-orders/from-result/route");

const RESULT = "a1a1a1a1-0000-4000-8000-000000000001";
const PARTNER = "a1a1a1a1-0000-4000-8000-000000000002";
const SOLO = "11111111-1111-4111-8111-111111111111";

const post = (pay: "link" | "in_store") =>
  POST(
    new Request("https://x.test/api/staff-orders/from-result", {
      method: "POST",
      body: JSON.stringify({
        responseId: RESULT,
        email: "ada@example.com",
        phone: "91234567",
        discoverySource: "instagram",
        suggestedSize: "M",
        suggestedTier: "premium",
        preferenceLines: [{ item_id: 1, quantity: 1, category: "cover" }],
        shippingMethodId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        shippingAddress: { recipient: "Ada", line1: "1 Road", city: "SG", postal_code: "123456" },
        fulfilment: "ship",
        pay,
      }),
    }),
  );

const work = () => h.db.admin_audit_log ?? [];

beforeEach(() => {
  vi.clearAllMocks();
  h.failAudit = false;
  h.db = {
    mp_staff: [{ id: SOLO, name: "Solo", admin_user_id: "m-solo", archived_at: null }],
    mp_config_responses: [
      { id: RESULT, status: null, order_id: null },
      { id: PARTNER, status: "held", order_id: null },
    ],
    admin_audit_log: [],
  };
  h.submit.mockResolvedValue({ ok: true, resultId: RESULT });
  h.create.mockResolvedValue({
    ok: true,
    orderId: "order-1",
    orderNumber: "MP-1",
    token: "11111111-1111-4111-8111-111111111111",
    expiresAt: "2026-12-23T00:00:00.000Z",
    total: 888,
    locale: "en-SG",
    resultIds: [RESULT, PARTNER],
    handOverOnPayment: false,
  });
  h.send.mockResolvedValue({ ok: true, sentTo: "ada@example.com" });
});

describe("Staff making an Order from a Result records the work on each Result", () => {
  it("a Payment link writes the order row and a Result-keyed row for each Result in the Order", async () => {
    const res = await post("link");
    expect(res.status).toBe(201);
    const order = work().filter((r) => r.entity_type === "order");
    const results = work().filter((r) => r.entity_type === "mp_config_response");
    expect(order).toEqual([
      expect.objectContaining({ action: "order.staff_create_from_result", entity_id: "order-1", actor_profile_id: SOLO }),
    ]);
    expect(results.map((r) => r.entity_id).sort()).toEqual([RESULT, PARTNER].sort());
    for (const row of results) {
      expect(row).toMatchObject({
        action: "result.pay_link_made",
        actor_id: "auth-solo",
        actor_email: "solo@mpillow.test",
        actor_profile_id: SOLO,
        after: { order_id: "order-1", order_number: "MP-1", total: 888, pay: "link" },
      });
    }
  });

  it("Pay in-store writes result.pay_in_store_made for each Result", async () => {
    expect((await post("in_store")).status).toBe(201);
    const results = work().filter((r) => r.entity_type === "mp_config_response");
    expect(results.map((r) => [r.entity_id, r.action]).sort()).toEqual(
      [
        [PARTNER, "result.pay_in_store_made"],
        [RESULT, "result.pay_in_store_made"],
      ].sort(),
    );
  });

  it("an Order that is not made records no Staff work", async () => {
    h.create.mockResolvedValue({ ok: false, status: 409, error: "Result already has an Order", orderId: "order-0" });
    expect((await post("link")).status).toBe(409);
    expect(work()).toEqual([]);
  });

  it("a failing audit insert does not change the response or the Payment request", async () => {
    const recorded = await (await post("link")).json();
    h.db.admin_audit_log = [];
    h.failAudit = true;
    vi.clearAllMocks();
    const res = await post("link");
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(recorded);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(work()).toEqual([]);
  });
});
