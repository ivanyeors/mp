import { describe, expect, it, vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

let db: FakeDb;

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(db) }));
vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => null }));

const route = await import("../route");

const ORDER = "00000000-0000-4000-8000-0000005e0001";
const OTHER_ORDER = "00000000-0000-4000-8000-0000005e0002";
const RESULT = "00000000-0000-4000-8000-0000005e9001";

const seed = (result: Record<string, unknown>) => {
  db = {
    orders: [
      { id: ORDER, shipping_address: null },
      { id: OTHER_ORDER, shipping_address: null },
    ],
    mp_config_responses: [{ id: RESULT, order_item_id: null, ...result }],
  };
};

const call = async (method: "POST" | "DELETE", orderId: string) => {
  const req = new Request(`https://x.test/api/shop/orders/${orderId}/mp-config-link`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ response_id: RESULT }),
  });
  const res = await route[method](req as never, { params: Promise.resolve({ id: orderId }) });
  return { status: res.status, body: (await res.json()) as { error?: string; code?: string } };
};

const result = () => db.mp_config_responses[0];

describe("Order page Linked result card: a Result awaiting payment", () => {
  it("can't be unlinked from its Order", async () => {
    seed({ status: "awaiting_payment", order_id: ORDER });
    const res = await call("DELETE", ORDER);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("awaiting_payment");
    expect(res.body.error).toMatch(/cancel the Order to free it/);
    expect(result().order_id).toBe(ORDER);
  });

  it("can't be linked to another Order, even if it has lost its own", async () => {
    seed({ status: "awaiting_payment", order_id: null });
    const res = await call("POST", OTHER_ORDER);
    expect(res.status).toBe(409);
    expect(result().order_id).toBeNull();
  });

  it("still lets a paid Result be unlinked and a draft be linked", async () => {
    seed({ status: "captured", order_id: ORDER });
    expect((await call("DELETE", ORDER)).status).toBe(200);
    expect(result().order_id).toBeNull();

    seed({ status: "draft", order_id: null });
    expect((await call("POST", OTHER_ORDER)).status).toBe(200);
    expect(result().order_id).toBe(OTHER_ORDER);
  });
});
