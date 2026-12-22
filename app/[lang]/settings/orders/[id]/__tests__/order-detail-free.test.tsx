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
  Select: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: () => null,
  SelectGroupLabel: () => null,
  SelectItem: () => null,
}));
vi.mock("../easyship-fulfilment", () => ({ EasyshipFulfilment: () => null }));

const { default: OrderDetailPage } = await import("../order-detail-client");

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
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
  line1: "200 Middle Road #01-02",
  line2: null,
  city: "Singapore",
  state: null,
  postal_code: "188980",
  country: "SG",
};

const mount = async (order: Record<string, unknown>) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <OrderDetailPage
        canEdit
        canRefund
        initialData={{
          order: {
            ok: true,
            margin: null,
            row: {
              id: "o1",
              order_number: "MP-20261221-0001",
              email: "mei.tan@example.com",
              phone: null,
              customer_id: null,
              customer: null,
              subtotal: 65,
              shipping_cost: 0,
              tax: 0,
              discount: 65,
              discount_amount: 65,
              total: 0,
              amount_captured: 0,
              amount_refunded: 0,
              currency: "SGD",
              paid_at: "2026-12-21T05:19:00Z",
              payment_method: "free",
              payment_reference: null,
              shipping_address: ADDRESS,
              billing_address: ADDRESS,
              order_items: [
                {
                  id: "i1",
                  variant_id: "v1",
                  kind: "goods",
                  product_title: "Deep Blue Linen Pillow Case",
                  variant_title: "XS",
                  quantity: 1,
                  unit_price: 65,
                  total_price: 65,
                  discount_amount: 65,
                  returned_quantity: 0,
                },
              ],
              created_at: "2026-12-21T05:19:00Z",
              updated_at: "2026-12-21T05:19:00Z",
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

const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

describe("Order page: a free Staff order", () => {
  it("says it was free, and that cancelling it moves no money", async () => {
    await mount({ status: "confirmed" });
    expect(host.textContent).toContain("Free, nothing to pay");
    expect(button("Refund")).toBeUndefined();
    expect(button("Restock returned items")).toBeUndefined();
    await act(async () => button("Cancel order")!.click());
    expect(document.body.textContent).toContain("This order was free, so no money moves. Restock what comes back afterwards.");
  });

  it("offers Restock once it is cancelled, since its stock left when it was confirmed", async () => {
    await mount({ status: "cancelled", cancelled_at: "2026-12-21T06:00:00Z" });
    expect(button("Restock returned items")).toBeDefined();
  });
});

describe("Order page: a past order for the Cervical Neck Support, which is no longer sold on its own", () => {
  it("still shows the line's name, size and price", async () => {
    const line = {
      id: "i1",
      variant_id: "v-neck",
      kind: "goods",
      product_title: "Cervical Neck Support",
      variant_title: "M",
      quantity: 1,
      unit_price: 49,
      total_price: 49,
      discount_amount: 0,
      returned_quantity: 0,
    };
    await mount({ status: "delivered", subtotal: 49, total: 49, discount: 0, discount_amount: 0, order_items: [line] });
    expect(host.textContent).toContain("Cervical Neck Support");
    expect(host.textContent).toContain("49.00");
  });
});
