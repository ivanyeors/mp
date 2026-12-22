// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";
import { ORDER_PAYMENT_POLL_MS } from "@/hooks/use-order-payment-watch";
import { PAYMENT_EVENT_RETRIES, PAYMENT_EVENT_RETRY_MS } from "@/lib/staff-orders/pay-link-view";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "o1" }),
  usePathname: () => "/en-sg/settings/orders/o1",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
const { toast } = await import("sonner");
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
      Mark paid another way
    </button>
  ),
}));

const { default: OrderDetailPage } = await import("../order-detail-client");

const FAILS = Symbol("fails");
let answers: Record<string, unknown> = {};
beforeEach(() => {
  answers = {};
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const path = String(url);
      const key = Object.keys(answers).find((k) => path.endsWith(k));
      if (!key) return new Promise(() => {});
      const answer = answers[key];
      return Promise.resolve(typeof answer === "function" ? answer() : answer).then((body) =>
        body === FAILS
          ? { ok: false, status: 500, json: async () => ({ error: "Down" }) }
          : { ok: true, status: 200, json: async () => body },
      );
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
  vi.useRealTimers();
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
    const markPaid = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Mark paid another way")!;
    await act(async () => markPaid.click());
    await act(async () => {});

    expect(linkedResultBadges()).not.toContain("Awaiting payment");
    expect(linkedResultBadges()).toContain("Released");
  });

  it("keeps the loaded order on screen when a refresh fails", async () => {
    await mount(UNPAID);
    answers = { "/api/shop/orders/o1": FAILS, "/api/shop/orders/o1/timeline": FAILS };
    const markPaid = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Mark paid another way")!;
    await act(async () => markPaid.click());
    await act(async () => {});

    expect(host.textContent).not.toContain("Order not found.");
    expect(host.querySelector("h1")?.textContent).toContain("Order #MP-20261216-0005");
    expect(toast.success).not.toHaveBeenCalled();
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

const SESSION = "cs_test_1";
const paymentEvent = (metadata: Record<string, unknown>) => ({
  id: "e1",
  order_id: "o1",
  event_type: "payment_confirmed",
  message: "Payment confirmed",
  metadata,
  created_at: "2026-12-16T03:00:00Z",
});
const orderRow = (order: Record<string, unknown>, timeline: unknown[]) => ({
  ok: true,
  row: { id: "o1", order_number: "MP-20261216-0005", email: "mei.tan@example.com", total: 396, shipping_address: ADDRESS, order_items: [], timeline, ...order },
});
const paidAnswers = (order: Record<string, unknown>, metadata: Record<string, unknown>) => ({
  "/api/shop/orders/o1": orderRow(order, [paymentEvent(metadata)]),
  "/api/shop/orders/o1/timeline": { ok: true, events: [paymentEvent(metadata)] },
  "/api/shop/orders/o1/mp-config-link": {
    responses: [
      { id: "r1", data: { name: "Mei Tan" }, is_final: true, source: "online_purchase", order_item_id: null, created_at: "2026-12-16T02:00:00Z", order_id: "o1", status: "captured" },
    ],
  },
});

const watchPageSwaps = () => {
  const swaps: string[] = [];
  const seen = (records: MutationRecord[]) => {
    for (const r of records)
      for (const n of r.removedNodes)
        if (n instanceof Element && (n.matches("h1") || n.querySelector("h1"))) swaps.push("page removed");
  };
  const observer = new MutationObserver(seen);
  observer.observe(host, { childList: true, subtree: true });
  return () => {
    seen(observer.takeRecords());
    observer.disconnect();
    return swaps;
  };
};
const poll = async () => {
  await act(async () => vi.advanceTimersByTimeAsync(ORDER_PAYMENT_POLL_MS));
  for (let i = 0; i < 5; i++) await act(async () => {});
};
const isAboveItems = (el: Element) => {
  const items = [...host.querySelectorAll("div")].find((d) => d.textContent?.trim() === "Order items")!;
  return Boolean(el.compareDocumentPosition(items) & Node.DOCUMENT_POSITION_FOLLOWING);
};

describe("Order page: the payment link card watches for the payment", () => {
  it("turns to Paid through the link at the top when the webhook paid it, without a reload or the page spinner, and says so once", async () => {
    vi.useFakeTimers();
    await mount(UNPAID);
    expect(host.querySelector("[aria-label='Payment link QR code']")).not.toBeNull();
    const swaps = watchPageSwaps();

    const paid = paidAnswers(
      { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "stripe" },
      { stripe_session_id: SESSION, payment_intent: "pi_test_1" },
    );
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    let orderReads = 0;
    const order = paid["/api/shop/orders/o1"];
    answers = { ...paid, "/api/shop/orders/o1": () => (++orderReads === 1 ? order : held.then(() => order)) };
    await poll();

    expect(orderReads).toBe(2);
    expect(host.querySelector("h1")?.textContent).toContain("Order #MP-20261216-0005");
    expect(host.querySelector(".animate-spin")).toBeNull();
    release();
    for (let i = 0; i < 5; i++) await act(async () => {});

    const card = host.querySelector("[data-payment-link=paidByLink]");
    expect(card?.textContent).toContain("Paid through the link");
    expect(isAboveItems(card!)).toBe(true);
    expect(host.querySelector("[aria-label='Payment link QR code']")).toBeNull();
    expect(swaps()).toEqual([]);
    expect(linkedResultBadges()).toContain("Released");

    await poll();
    await poll();
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("Order #MP-20261216-0005 paid.", {
      description: "The customer paid through the link.",
    });
  });

  it("shows a staff mark from another tab as marked paid, with no paid-through-the-link toast", async () => {
    vi.useFakeTimers();
    await mount(UNPAID);

    answers = paidAnswers(
      { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "cash" },
      { source: "staff_mark_paid", marked_by: "sg@example.com", payment_method: "cash", payment_intent: null },
    );
    await poll();

    const card = host.querySelector("[data-payment-link=markedPaid]");
    expect(card?.textContent).toContain("Marked paid by staff");
    expect(card?.textContent).toContain("sg@example.com marked it paid");
    expect(isAboveItems(card!)).toBe(true);
    expect(host.textContent).not.toContain("Paid through the link");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("still turns paid from the polled order when re-reading the order fails", async () => {
    vi.useFakeTimers();
    await mount(UNPAID);
    const paid = paidAnswers(
      { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "stripe" },
      { stripe_session_id: SESSION, payment_intent: "pi_test_1" },
    );
    let orderReads = 0;
    const order = paid["/api/shop/orders/o1"];
    answers = { ...paid, "/api/shop/orders/o1": () => (++orderReads === 1 ? order : FAILS) };
    await poll();
    await poll();

    expect(orderReads).toBe(2);
    expect(host.querySelector("[data-payment-link=paidByLink]")).not.toBeNull();
    expect(host.querySelector("[aria-label='Payment link QR code']")).toBeNull();
    expect(buttons()).not.toContain("Mark paid another way");
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("gives no paid-through-the-link toast when this tab marks it paid", async () => {
    await mount(UNPAID);
    answers = paidAnswers(
      { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "stripe" },
      { source: "staff_mark_paid", marked_by: "sg@example.com", payment_method: "stripe", payment_intent: "pi_counter" },
    );
    const markPaid = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Mark paid another way")!;
    await act(async () => markPaid.click());
    for (let i = 0; i < 5; i++) await act(async () => {});

    expect(host.querySelector("[data-payment-link=markedPaid]")).not.toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows paid at once, then turns to Paid through the link when the webhook's payment event lands", async () => {
    vi.useFakeTimers();
    await mount(UNPAID);
    const paidRow = { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "stripe" };
    const webhook = { stripe_session_id: SESSION, payment_intent: "pi_test_1" };
    answers = {
      ...paidAnswers(paidRow, webhook),
      "/api/shop/orders/o1": orderRow(paidRow, []),
      "/api/shop/orders/o1/timeline": { ok: true, events: [] },
    };
    await poll();
    expect(host.querySelector("[aria-label='Payment link QR code']")).toBeNull();
    expect(buttons()).not.toContain("Mark paid another way");
    expect(host.querySelector("[data-payment-link=paid]")).not.toBeNull();
    expect(toast.success).not.toHaveBeenCalled();

    answers = paidAnswers(paidRow, webhook);
    await act(async () => vi.advanceTimersByTimeAsync(PAYMENT_EVENT_RETRY_MS));
    for (let i = 0; i < 5; i++) await act(async () => {});
    expect(host.querySelector("[data-payment-link=paidByLink]")).not.toBeNull();
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("re-reads the timeline quietly, and stops after its tries when no payment event ever lands", async () => {
    vi.useFakeTimers();
    await mount(UNPAID);
    const paidRow = { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "stripe" };
    answers = {
      ...paidAnswers(paidRow, {}),
      "/api/shop/orders/o1": orderRow(paidRow, []),
      "/api/shop/orders/o1/timeline": { ok: true, events: [] },
    };
    await poll();
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    answers["/api/shop/orders/o1/timeline"] = () => held.then(() => ({ ok: true, events: [] }));
    await act(async () => vi.advanceTimersByTimeAsync(PAYMENT_EVENT_RETRY_MS));
    expect(host.textContent).not.toContain("Loading timeline");
    release();
    for (let i = 0; i < PAYMENT_EVENT_RETRIES + 3; i++) {
      await act(async () => vi.advanceTimersByTimeAsync(PAYMENT_EVENT_RETRY_MS));
    }
    const timelineReads = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) =>
      String(c[0]).endsWith("/timeline"),
    ).length;
    expect(timelineReads).toBe(PAYMENT_EVENT_RETRIES + 1);
    expect(host.querySelector("[data-payment-link=paid]")).not.toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("goes by the polled timeline when the timeline read fails", async () => {
    vi.useFakeTimers();
    await mount(UNPAID);
    answers = {
      ...paidAnswers(
        { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "stripe" },
        { stripe_session_id: SESSION, payment_intent: "pi_test_1" },
      ),
      "/api/shop/orders/o1/timeline": FAILS,
    };
    await poll();
    expect(host.querySelector("[data-payment-link=paidByLink]")).not.toBeNull();
    expect(host.textContent).toContain("Payment confirmed");
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("keeps an internal note typed while waiting, and moves the status picker to the paid status", async () => {
    vi.useFakeTimers();
    await mount(UNPAID);
    const notes = [...host.querySelectorAll("textarea")].find((t) => !t.placeholder?.startsWith("Add a note"))!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(notes, "Wants a spare cover");
      notes.dispatchEvent(new Event("input", { bubbles: true }));
    });
    answers = {
      ...paidAnswers(
        { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "stripe", internal_notes: null },
        { stripe_session_id: SESSION, payment_intent: "pi_test_1" },
      ),
    };
    const order = answers["/api/shop/orders/o1"];
    let reads = 0;
    answers["/api/shop/orders/o1"] = () => (++reads === 1 ? order : FAILS);
    await poll();
    expect(host.querySelector("[data-payment-link=paidByLink]")).not.toBeNull();
    expect(notes.value).toBe("Wants a spare cover");
    const update = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Update")!;
    expect(update.disabled).toBe(true);
  });

  it("keeps watching while the link is expired, since a payment already under way can still land", async () => {
    vi.useFakeTimers();
    await mount({ ...UNPAID, link: { ...UNPAID.link, expiresAt: "2020-01-01T00:00:00Z" } });
    answers = paidAnswers(
      { status: "confirmed", paid_at: "2026-12-16T03:00:00Z", payment_method: "stripe" },
      { stripe_session_id: SESSION, payment_intent: "pi_test_1" },
    );
    await poll();
    expect(host.querySelector("[data-payment-link=paidByLink]")).not.toBeNull();
  });

  it("keeps a paid order's card compact in the side column and does not watch it", async () => {
    await mount({ ...PAID, order: { ...PAID.order, payment_method: "stripe" } });
    const card = host.querySelector("[data-payment-link=paid]")!;
    expect(card.textContent).toContain("The link is closed.");
    expect(isAboveItems(card)).toBe(false);
    const calls = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));
    expect(calls).not.toContain("/api/shop/orders/o1");
  });
});
