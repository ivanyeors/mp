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
vi.mock("../mark-paid-dialog", () => ({
  MarkPaidDialog: ({ onPaid }: { onPaid: () => void }) => (
    <button type="button" onClick={onPaid}>
      Mark as paid
    </button>
  ),
}));

const { default: OrderDetailPage } = await import("../order-detail-client");

let answers: Record<string, unknown> = {};
let calls: string[] = [];
let offline = false;
beforeEach(() => {
  answers = {};
  calls = [];
  offline = false;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const path = String(url);
      calls.push(path);
      if (offline && path.endsWith("/collect")) return Promise.reject(new TypeError("Failed to fetch"));
      const key = Object.keys(answers).find((k) => path.endsWith(k));
      if (!key) return new Promise(() => {});
      return Promise.resolve({ ok: true, status: 200, json: async () => answers[key] });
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

type Case = {
  order: Record<string, unknown>;
  result: Record<string, unknown>;
  link: { lastSentAt: string | null; lastSentTo: string | null; sendCount: number };
};

const mount = async ({ order, result, link }: Case) => {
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
              order_number: "MP-20261216-0005",
              email: "mei.tan@example.com",
              phone: null,
              customer_id: null,
              customer: null,
              subtotal: 396,
              shipping_cost: 0,
              tax: 0,
              discount: 0,
              total: 396,
              currency: "SGD",
              payment_method: null,
              payment_reference: null,
              shipping_address: ADDRESS,
              billing_address: ADDRESS,
              order_items: [],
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
                ...result,
              },
            ],
          },
          paymentLink: {
            token: "tok",
            expiresAt: "2099-12-23T02:00:00Z",
            createdByEmail: "staff@example.com",
            locale: "en-SG",
            ...link,
          },
        }}
      />,
    ),
  );
};

const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const STUDIO = { id: "p1", name: "Mpillow Studio Tai Seng" };
const COLLECT = { ...ADDRESS, line1: "18 Tai Seng Street", collect_location: STUDIO };
const RESULT = { status: "captured" };
const LINK = { lastSentAt: null, lastSentTo: null, sendCount: 0 };
const paidSelfCollect: Case = {
  order: { status: "confirmed", paid_at: "2026-12-17T03:00:00Z", shipping_address: COLLECT },
  result: RESULT,
  link: LINK,
};

describe("Order page: Fulfillment card on a Self-collect Order", () => {
  it("offers Mark as collected and not Mark as shipped once paid", async () => {
    await mount(paidSelfCollect);
    expect(buttons()).toContain("Mark as collected");
    expect(buttons().some((b) => b.includes("Mark as shipped"))).toBe(false);
  });

  it("keeps Mark as shipped, and no Mark as collected, on a paid courier Order", async () => {
    await mount({ ...paidSelfCollect, order: { status: "confirmed", paid_at: "2026-12-17T03:00:00Z" } });
    expect(buttons().some((b) => b.includes("Mark as shipped"))).toBe(true);
    expect(buttons()).not.toContain("Mark as collected");
  });

  it("offers Mark as collected on an undelivered partially refunded Order, and neither button once it was delivered", async () => {
    await mount({ ...paidSelfCollect, order: { ...paidSelfCollect.order, status: "partially_refunded", delivered_at: null } });
    expect(buttons()).toContain("Mark as collected");

    act(() => root?.unmount());
    host.remove();
    await mount({ ...paidSelfCollect, order: { ...paidSelfCollect.order, status: "partially_refunded", delivered_at: "2026-12-16T03:00:00Z" } });
    expect(buttons()).not.toContain("Mark as collected");
    expect(buttons().some((b) => b.includes("Mark as shipped"))).toBe(false);
  });

  for (const status of ["pending", "delivered", "cancelled"]) {
    it(`offers neither button on a ${status} Self-collect Order`, async () => {
      await mount({ ...paidSelfCollect, order: { ...paidSelfCollect.order, status } });
      expect(buttons()).not.toContain("Mark as collected");
      expect(buttons().some((b) => b.includes("Mark as shipped"))).toBe(false);
    });
  }

  it("confirms with no fields, posts to collect, and then shows the Order delivered", async () => {
    await mount(paidSelfCollect);
    const open = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Mark as collected")!;
    await act(async () => open.click());
    const dialog = document.querySelector("[role=dialog]")!;
    expect(dialog.textContent).toContain("Mpillow Studio Tai Seng");
    expect(dialog.querySelectorAll("input, textarea")).toHaveLength(0);

    answers = {
      "/api/shop/orders/o1/collect": { ok: true },
      "/api/shop/orders/o1": {
        row: { id: "o1", order_number: "MP-20261216-0005", email: "mei.tan@example.com", total: 396, order_items: [], ...paidSelfCollect.order, status: "delivered", delivered_at: "2026-12-17T04:00:00Z" },
      },
      "/api/shop/orders/o1/timeline": {
        events: [{ id: "e1", order_id: "o1", event_type: "order_collected", message: "Collected by the customer at Mpillow Studio Tai Seng.", created_at: "2026-12-17T04:00:00Z" }],
      },
    };
    const confirm = [...dialog.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Confirm collected")!;
    await act(async () => confirm.click());
    await act(async () => {});

    expect(calls.some((c) => c.endsWith("/api/shop/orders/o1/collect"))).toBe(true);
    expect(buttons()).not.toContain("Mark as collected");
    expect(host.textContent).toContain("Collected by the customer at Mpillow Studio Tai Seng.");
  });

  it("shows an error in the dialog, and keeps the Order open, when the phone is offline", async () => {
    await mount(paidSelfCollect);
    offline = true;
    const open = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Mark as collected")!;
    await act(async () => open.click());
    const dialog = document.querySelector("[role=dialog]")!;
    const confirm = [...dialog.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Confirm collected")!;
    await act(async () => confirm.click());
    await act(async () => {});

    expect(calls.some((c) => c.endsWith("/api/shop/orders/o1/collect"))).toBe(true);
    const alert = document.querySelector("[role=dialog] [role=alert]");
    expect(alert?.textContent).toContain("Could not reach the server");
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
  });
});
