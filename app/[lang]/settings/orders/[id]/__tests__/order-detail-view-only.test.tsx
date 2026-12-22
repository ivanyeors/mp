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
vi.mock("../mark-paid-dialog", () => ({
  MarkPaidDialog: () => <button type="button">Mark paid another way</button>,
}));
vi.mock("../refund-dialog", () => ({ RefundDialog: () => <button type="button">Refund</button> }));
vi.mock("../record-refund-dialog", () => ({ RecordRefundDialog: () => <button type="button">Record a refund</button> }));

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

const mount = async (canEdit: boolean, order: Record<string, unknown>, link = false, canRefund = canEdit) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <OrderDetailPage
        canEdit={canEdit}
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
              payment_method: "card",
              payment_reference: "pi_1",
              paid_at: "2026-12-16T03:00:00Z",
              inventory_deducted_at: null,
              amount_refunded: 50,
              refund_request_status: "requested",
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
          mpConfigLinks: {
            ok: true,
            responses: [
              {
                id: "r1",
                data: { name: "Mei Tan" },
                is_final: true,
                source: "online_purchase",
                order_item_id: null,
                created_at: "2026-12-16T02:00:00Z",
                order_id: "o1",
                status: "captured",
              },
            ],
          },
          paymentLink: link
            ? {
                token: "tok",
                expiresAt: "2099-12-23T02:00:00Z",
                createdByEmail: "staff@example.com",
                lastSentAt: null,
                lastSentTo: null,
                sendCount: 0,
                locale: "en-SG",
              }
            : null,
        }}
      />,
    ),
  );
};

const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const has = (label: string) => buttons().some((b) => b.includes(label));
const PAID = { status: "confirmed" };
const UNPAID = { status: "pending", paid_at: null, payment_reference: null, payment_method: null, amount_refunded: 0, refund_request_status: null };
const PAID_WRITES = [
  "Update",
  "Restock returned items",
  "Deduct stock",
  "Refund",
  "Cancel order",
  "Link existing",
  "Create result",
  "Save notes",
  "Mark as shipped",
  "Create label",
];

describe("Order detail for a role with Orders and not Orders Edit", () => {
  it("offers every write to a role with Orders Edit", async () => {
    await mount(true, PAID);
    for (const label of PAID_WRITES) expect(has(label), label).toBe(true);
    expect(host.querySelector('[aria-label="Unlink result"]')).not.toBeNull();
    expect(host.querySelector('input[placeholder="Add a note to this order…"]')).not.toBeNull();
    expect(host.querySelector("[data-status-select]")).not.toBeNull();
  });

  it("shows the order with no control that writes", async () => {
    await mount(false, PAID);
    expect(host.querySelector("h1")?.textContent).toContain("Order #MP-20261216-0005");
    expect(host.textContent).toContain("Silk cover");
    for (const label of PAID_WRITES) expect(has(label), label).toBe(false);
    expect(has("Approve refund")).toBe(false);
    expect(host.querySelector('[aria-label="Unlink result"]')).toBeNull();
    expect(host.querySelector('input[placeholder="Add a note to this order…"]')).toBeNull();
    expect(host.querySelector("[data-status-select]")).toBeNull();
    expect(host.textContent).toContain("Not deducted");
    const notes = host.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(notes.value).toBe("Wants a spare cover");
    expect(notes.readOnly).toBe(true);
    expect(writes).toEqual([]);
  });

  it("shows an unpaid order's payment link with no way to email it or mark it paid", async () => {
    await mount(true, UNPAID, true);
    expect(has("Email the link")).toBe(true);
    expect(has("Mark paid another way")).toBe(true);

    act(() => root?.unmount());
    host.remove();
    await mount(false, UNPAID, true);
    expect(host.querySelector("[aria-label='Payment link QR code']")).not.toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Payment link"]')?.value).toContain("tok");
    expect(has("Email the link")).toBe(false);
    expect(has("Mark paid another way")).toBe(false);
    expect(has("Cancel order")).toBe(false);
  });
});
