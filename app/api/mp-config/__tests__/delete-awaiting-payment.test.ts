import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

let db: FakeDb;
const releaseHold = vi.fn(async () => {});

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(db) }));
vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => null, getAdminContext: async () => null }));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: async () => {} }));
vi.mock("@/lib/authorization-hold", () => ({ releaseHold }));

const { DELETE } = await import("../responses/[id]/route");

const RESULT = "00000000-0000-4000-8000-0000005e9001";
const ORDER = "00000000-0000-4000-8000-0000005e0001";

const del = async () => {
  const res = await DELETE(
    new Request(`https://x.test/api/mp-config/responses/${RESULT}`, { method: "DELETE" }) as never,
    { params: Promise.resolve({ id: RESULT }) },
  );
  return { status: res.status, body: (await res.json()) as { ok?: boolean; error?: string; code?: string } };
};

const seed = (row: Record<string, unknown>) => {
  db = {
    mp_config_responses: [
      {
        id: RESULT,
        payment_intent_id: null,
        paired_build_id: null,
        authorized_amount: null,
        customer_email: "mei.tan@example.com",
        access_token: "t",
        currency: "SGD",
        ...row,
      },
    ],
  };
};

beforeEach(() => releaseHold.mockClear());

describe("Deleting a Result that is awaiting payment on its Order", () => {
  it("is refused with a clear reason, and the Result stays", async () => {
    seed({ status: "awaiting_payment", order_id: ORDER });
    const res = await del();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("awaiting_payment");
    expect(res.body.error).toMatch(/awaiting payment on its Order/);
    expect(res.body.error).toMatch(/Cancel the Order first/);
    expect(db.mp_config_responses).toHaveLength(1);
  });

  it("is refused on the status alone, even if the Order link is missing", async () => {
    seed({ status: "awaiting_payment", order_id: null, payment_intent_id: "pi_1" });
    const res = await del();
    expect(res.status).toBe(409);
    expect(db.mp_config_responses).toHaveLength(1);
    expect(releaseHold).not.toHaveBeenCalled();
  });

  it("still deletes a draft Result with no Order", async () => {
    seed({ status: "draft", order_id: null });
    const res = await del();
    expect(res.status).toBe(200);
    expect(db.mp_config_responses).toHaveLength(0);
  });
});
