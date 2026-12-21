import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const RMA = "0c0c0c0c-0000-4000-8000-0000000012b1";
const ORDER = "0c0c0c0c-0000-4000-8000-0000000012b2";
const LINE = "0c0c0c0c-1000-4000-8000-0000000012b2";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  refundPayment: vi.fn(async () => ({ id: "re_rma", amount: 4500, status: "succeeded" })),
  record: vi.fn(),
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
vi.mock("@/lib/stripe/refunds", () => ({ refundPayment: h.refundPayment }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/ecommerce/outside-refund", () => ({ recordOutsideRefund: h.record, refundRecordedForReturn: async () => null }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        ...client,
        from: (table: string) => {
          const q = client.from(table);
          if (table !== "rma_requests") return q;
          const maybeSingle = q.maybeSingle;
          return Object.assign(q, {
            maybeSingle: async () => {
              const r = await maybeSingle();
              const row = r.data as { id: string; order_id: string } | null;
              if (!row) return r;
              const order = h.db.orders.find((o) => o.id === row.order_id)!;
              return {
                ...r,
                data: {
                  ...row,
                  orders: { ...order, coupons: null, order_items: h.db.order_items.filter((i) => i.order_id === order.id) },
                  rma_request_items: h.db.rma_request_items.filter((i) => i.rma_request_id === row.id),
                },
              };
            },
          });
        },
      };
    },
  };
});

const actions = await import("../actions");

const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({ id, email: `${id}@x.test`, role_id: roleId, is_active: true, auth_user_id: `auth-${id}` });
const role = (id: string, permissions: string[]) => ({ id, key: id, name: id, is_system: false, grants_all: false, permissions });

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  vi.clearAllMocks();
  h.db = {
    admin_roles: [
      role("r-edit", ["returns", "returns-edit"]),
      role("r-refund", ["returns", "returns-edit", "returns-refund"]),
    ],
    admin_users: [member("editor", "r-edit"), member("refunder", "r-refund")],
    rma_requests: [{ id: RMA, order_id: ORDER, status: "received", resolution: "refund", admin_note: null }],
    rma_request_items: [{ id: "ri-1", rma_request_id: RMA, order_item_id: LINE, quantity: 1 }],
    orders: [
      {
        id: ORDER,
        payment_reference: "pi_rma",
        paid_at: "2026-12-01T03:00:00.000Z",
        payment_method: "stripe",
        subtotal: 90,
        shipping_amount: 0,
        discount_amount: 0,
        points_discount: 0,
        self_purchase_units: 0,
        total: 90,
        amount_refunded: 0,
        amount_captured: 90,
        currency: "SGD",
      },
    ],
    order_items: [
      { id: LINE, order_id: ORDER, quantity: 2, total_price: 90, discount_amount: 0, unit_price: 45, kind: "goods", customization_snapshot: null },
    ],
  };
});

describe("Issue refund on a return checks returns-refund", () => {
  it.each([
    ["issueRmaRefund", () => actions.issueRmaRefund(RMA)],
    ["issueRmaRefundForm", () => actions.issueRmaRefundForm(RMA, new FormData())],
  ])("%s is refused for Returns Edit without Refund money, and Stripe is not asked", async (_name, issue) => {
    signIn("editor");
    const before = JSON.stringify(h.db);
    await expect(issue()).rejects.toThrow("You don't have permission to change this");
    expect(h.refundPayment).not.toHaveBeenCalled();
    expect(h.record).not.toHaveBeenCalled();
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("refunds the returned item for Refund money", async () => {
    signIn("refunder");
    await expect(actions.issueRmaRefund(RMA)).resolves.toEqual({ ok: true, amount: 45 });
    expect(h.refundPayment).toHaveBeenCalledWith(
      expect.objectContaining({ paymentIntentId: "pi_rma", amount: 45, idempotencyKey: `rma_refund_${RMA}` }),
    );
  });

  it("leaves the other steps with Returns Edit", async () => {
    signIn("editor");
    await expect(actions.saveAdminNote(RMA, "Seams checked")).resolves.toEqual({ ok: true });
  });
});
