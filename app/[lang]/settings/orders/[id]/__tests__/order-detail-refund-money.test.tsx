// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "o1" }),
  usePathname: () => "/en-sg/settings/orders/o1",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: ReactNode }) => <div data-status-select>{children}</div>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: () => null,
  SelectGroupLabel: () => null,
  SelectItem: () => null,
}));
vi.mock("../easyship-fulfilment", () => ({
  EasyshipFulfilment: ({ canEdit }: { canEdit: boolean }) => (canEdit ? <button type="button">Create label</button> : null),
}));
vi.mock("../mark-paid-dialog", () => ({ MarkPaidDialog: () => <button type="button">Mark paid another way</button> }));
vi.mock("../refund-dialog", () => ({ RefundDialog: () => <button type="button">Refund</button> }));
vi.mock("../record-refund-dialog", () => ({ RecordRefundDialog: () => <button type="button">Record refund</button> }));

const { default: OrderDetailPage } = await import("../order-detail-client");

let writes: string[] = [];
beforeEach(() => {
  writes = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method && init.method !== "GET") writes.push(`${init.method} ${url}`);
      return new Promise(() => {});
    }),
  );
});

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

const ADDRESS = {
  recipient: "Mei Tan",
  line1: "5 Fernbrook Road",
  line2: null,
  city: "Singapore",
  state: null,
  postal_code: "534999",
  country: "SG",
};
const RESULT_LINE = {
  id: "i1",
  product_title: "Customised Mpillow M",
  quantity: 1,
  returned_quantity: 0,
  unit_price: 460,
  total_price: 460,
  customization_snapshot: { result_id: "res-1", product_type: "pillow", build_lines: [{ item_id: 3, quantity: 1, role: "cover" }] },
};

const mount = async (canRefund: boolean, order: Record<string, unknown>) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <OrderDetailPage
        canEdit
        canRefund={canRefund}
        initialData={{
          order: {
            ok: true,
            margin: null,
            row: {
              id: "o1",
              order_number: "MP-20261216-0005",
              email: "mei.tan@example.com",
              phone: null,
              customer_id: null,
              customer: null,
              subtotal: 396,
              total: 396,
              currency: "SGD",
              status: "confirmed",
              payment_method: "card",
              payment_reference: "pi_1",
              paid_at: "2026-12-16T03:00:00Z",
              amount_captured: 396,
              inventory_deducted_at: null,
              amount_refunded: 0,
              refund_request_status: null,
              shipping_address: ADDRESS,
              billing_address: ADDRESS,
              internal_notes: "Wants a spare cover",
              order_items: [
                { id: "i1", product_title: "Silk cover", quantity: 2, returned_quantity: 0, unit_price: 198, total_price: 396 },
              ],
              created_at: "2026-12-16T02:00:00Z",
              updated_at: "2026-12-16T02:00:00Z",
              ...order,
            },
          },
          timeline: { ok: true, rows: [], events: [] },
          mpConfigLinks: { ok: true, responses: [] },
          paymentLink: null,
        }}
      />,
    ),
  );
};

const remount = async (canRefund: boolean, order: Record<string, unknown>) => {
  act(() => root?.unmount());
  host.remove();
  await mount(canRefund, order);
};

const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const has = (label: string) => buttons().some((b) => b === label || b.endsWith(label));

const PAID = {};
const PAID_OUTSIDE_STRIPE = { payment_method: "bank_transfer", payment_reference: null };
const REQUESTED = {
  status: "delivered",
  delivered_at: "2026-12-18T03:00:00Z",
  refund_request_status: "requested",
  refund_requested_at: "2026-12-19T03:00:00Z",
  refund_request_note: "It is too firm for me",
  order_items: [RESULT_LINE],
};
const UNPAID = { status: "pending", paid_at: null, payment_reference: null, payment_method: null, amount_captured: 0 };
const FREE = { payment_method: "free", payment_reference: null, total: 0, amount_captured: 0 };

describe("Order detail for Orders Edit without Refund money", () => {
  it("hides Refund and Cancel order on a paid order, and keeps the processing", async () => {
    await mount(true, PAID);
    expect(has("Refund"), "Refund with Refund money").toBe(true);
    expect(has("Cancel order"), "Cancel order with Refund money").toBe(true);

    await remount(false, PAID);
    expect(has("Refund")).toBe(false);
    expect(has("Cancel order")).toBe(false);
    for (const label of ["Update", "Save notes", "Mark as shipped", "Create label", "Deduct stock"]) expect(has(label), label).toBe(true);
    expect(writes).toEqual([]);
  });

  it("hides Record refund on an order paid outside Stripe", async () => {
    await mount(true, PAID_OUTSIDE_STRIPE);
    expect(has("Record refund"), "Record refund with Refund money").toBe(true);

    await remount(false, PAID_OUTSIDE_STRIPE);
    expect(has("Record refund")).toBe(false);
  });

  it("offers Reject request but not Approve refund on a customer's refund request", async () => {
    await mount(true, REQUESTED);
    expect(has("Approve refund"), "Approve refund with Refund money").toBe(true);
    expect(host.textContent).toContain("Customer returned the product in person");

    await remount(false, REQUESTED);
    expect(host.textContent).toContain("It is too firm for me");
    expect(has("Reject request")).toBe(true);
    expect(has("Approve refund")).toBe(false);
    expect(host.textContent).not.toContain("Customer returned the product in person");
    expect(has("Refund")).toBe(false);
  });

  it.each([
    ["an unpaid", UNPAID],
    ["a free", FREE],
  ])("still offers Cancel order on %s order, which sends no money back", async (_what, order) => {
    await mount(false, order);
    expect(has("Cancel order")).toBe(true);
    expect(has("Refund")).toBe(false);
  });
});
