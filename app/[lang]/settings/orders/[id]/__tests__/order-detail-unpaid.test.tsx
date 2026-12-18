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
beforeEach(() => {
  answers = {};
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const path = String(url);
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
  link: { lastSentAt: string | null; lastSentTo: string | null; sendCount: number; expiresAt?: string };
};

const mount = async ({ order, result, link }: Case) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <OrderDetailPage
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

const linkedResultBadges = () => {
  const title = [...host.querySelectorAll("div")].find((d) => d.textContent?.trim() === "Linked result")!;
  const card = title.closest("[data-slot=card]") ?? title.parentElement!.parentElement!;
  return [...card.querySelectorAll("[data-slot=badge]")].map((b) => b.textContent?.trim());
};
const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");

const UNPAID: Case = {
  order: { status: "pending", paid_at: null },
  result: { status: "awaiting_payment" },
  link: { lastSentAt: null, lastSentTo: null, sendCount: 0 },
};
const PAID: Case = {
  order: { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "paynow" },
  result: { status: "captured" },
  link: { lastSentAt: "2026-12-16T02:05:00Z", lastSentTo: "mei.tan@example.com", sendCount: 1 },
};

describe("Order page: an unpaid Order from Pay in-store", () => {
  it("labels the linked Result Awaiting payment, not Released", async () => {
    await mount(UNPAID);
    expect(linkedResultBadges()).toContain("Awaiting payment");
    expect(linkedResultBadges()).not.toContain("Released");
  });

  it("offers no Mark as shipped until the Order is paid", async () => {
    await mount(UNPAID);
    expect(buttons().some((b) => b.includes("Mark as shipped"))).toBe(false);
    expect(host.textContent).toContain("Ship it once the order is paid.");
  });

  it("offers no Unlink for a Result awaiting payment, and Unlink once it is paid", async () => {
    await mount(UNPAID);
    expect(host.querySelector('[aria-label="Unlink result"]')).toBeNull();

    act(() => root?.unmount());
    host.remove();
    await mount(PAID);
    expect(host.querySelector('[aria-label="Unlink result"]')).not.toBeNull();
  });

  it("shows the Result as paid after Mark as paid, without reloading the page", async () => {
    await mount(UNPAID);
    answers = {
      "/api/shop/orders/o1": { row: { id: "o1", order_number: "MP-20261216-0005", email: "mei.tan@example.com", total: 396, shipping_address: ADDRESS, order_items: [], ...PAID.order } },
      "/api/shop/orders/o1/timeline": { events: [] },
      "/api/shop/orders/o1/mp-config-link": {
        responses: [
          { id: "r1", data: { name: "Mei Tan" }, is_final: true, source: "online_purchase", order_item_id: null, created_at: "2026-12-16T02:00:00Z", order_id: "o1", status: "captured" },
        ],
      },
    };
    const markPaid = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Mark as paid")!;
    await act(async () => markPaid.click());
    await act(async () => {});

    expect(linkedResultBadges()).not.toContain("Awaiting payment");
    expect(linkedResultBadges()).toContain("Released");
  });

  it("shows the payment link QR above the order's items while unpaid, and no QR once paid", async () => {
    await mount(UNPAID);
    const qr = host.querySelector("[aria-label='Payment link QR code']")!;
    const items = [...host.querySelectorAll("div")].find((d) => d.textContent?.trim() === "Order items")!;
    expect(qr.compareDocumentPosition(items) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    act(() => root?.unmount());
    host.remove();
    await mount(PAID);
    expect(host.querySelector("[aria-label='Payment link QR code']")).toBeNull();
  });

  it("keeps an expired link's card on top with no QR", async () => {
    await mount({ ...UNPAID, link: { ...UNPAID.link, expiresAt: "2020-01-01T00:00:00Z" } });
    expect(host.querySelector("[aria-label='Payment link QR code']")).toBeNull();
    const renew = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Renew and email it")!;
    const items = [...host.querySelectorAll("div")].find((d) => d.textContent?.trim() === "Order items")!;
    expect(renew.compareDocumentPosition(items) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says Email the link for a link that was never sent", async () => {
    await mount(UNPAID);
    expect(buttons()).toContain("Email the link");
    expect(buttons()).not.toContain("Email the link again");
    expect(host.textContent).toContain("Not emailed yet.");
  });

  it("offers Email the link again when it was emailed, and Mark as shipped once paid", async () => {
    await mount({ ...PAID, order: { ...UNPAID.order } });
    expect(buttons()).toContain("Email the link again");

    act(() => root?.unmount());
    host.remove();
    await mount(PAID);
    expect(buttons().some((b) => b.includes("Mark as shipped"))).toBe(true);
    expect(linkedResultBadges()).toContain("Released");
    expect(linkedResultBadges()).not.toContain("Awaiting payment");
  });
});
