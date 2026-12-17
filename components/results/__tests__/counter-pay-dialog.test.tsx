// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settle, until } from "@/components/block-editor/__tests__/dom";
import type { CounterPay } from "@/lib/configurator/counter-pay";
import { CounterPayDialog } from "../counter-pay-dialog";

const PAY: CounterPay = {
  orderId: "order-1",
  orderNumber: "MP-1001",
  url: "https://mpillow.test/pay/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  totalLabel: "SGD 436.00",
  emailedTo: "ada@x.test",
  emailError: null,
};

let stored: Record<string, unknown>;
let ticks: Array<() => void>;
let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  stored = { status: "pending", paid_at: null, hand_over_on_payment: true, shipping_address: { collect_location: { id: "s", name: "Studio" } } };
  ticks = [];
  vi.spyOn(window, "setInterval").mockImplementation(((fn: () => void) => {
    ticks.push(fn);
    return ticks.length;
  }) as typeof window.setInterval);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      if (String(input) !== "/api/shop/orders/order-1") return new Response("{}", { status: 404 });
      return new Response(JSON.stringify({ ok: true, row: { id: "order-1", ...stored } }));
    }),
  );
});

afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  await settle();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mount = async (pay: CounterPay | null) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<CounterPayDialog pay={pay} onClose={() => undefined} />));
  await settle();
};
const dialogText = () => document.querySelector('[role="dialog"]')?.textContent ?? "";
const nextPoll = () => act(async () => ticks.at(-1)!());

describe("CounterPayDialog", () => {
  it("shows the QR and link and waits while the Order is unpaid, though the Order will be handed over", async () => {
    await mount(PAY);
    await until(() => document.querySelector('[role="dialog"]'));
    await settle(20);
    expect(document.querySelector('svg[aria-label="Payment link QR code"]')).not.toBeNull();
    expect(dialogText()).toContain("Waiting for payment");
    expect(dialogText()).toContain("emailed to ada@x.test");
    expect(dialogText()).not.toContain("Paid.");
  });

  it("turns to Paid by itself when the Order is paid, worded from the Order", async () => {
    await mount(PAY);
    await until(() => dialogText().includes("Waiting for payment"));

    stored = { ...stored, status: "delivered", paid_at: "2026-12-16T10:00:00Z" };
    await nextPoll();
    await until(() => dialogText().includes("Paid. Hand over the pillow."));
    expect(dialogText()).not.toContain("Waiting for payment");
  });

  it.each([
    ["a Pre-order Self-collect", { hand_over_on_payment: false }, "Paid. We'll tell the customer when it's ready to collect."],
    ["Ship", { hand_over_on_payment: false, shipping_address: { recipient: "Ada", line1: "1 Road" } }, "Paid. This order will be shipped."],
  ])("%s", async (_why, change, wording) => {
    stored = { ...stored, ...change, status: "confirmed", paid_at: "2026-12-16T10:00:00Z" };
    await mount(PAY);
    await until(() => dialogText().includes(wording));
  });

  it("stops asking once the Order is paid", async () => {
    stored = { ...stored, status: "delivered", paid_at: "2026-12-16T10:00:00Z" };
    await mount(PAY);
    await until(() => dialogText().includes("Paid."));
    const calls = (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    await settle(30);
    expect((fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(calls);
  });

  it("reads the total from the polled Order, so Staff see the amount after points", async () => {
    stored = { ...stored, total: 436, currency: "SGD", points_spent: 0 };
    await mount(PAY);
    await until(() => dialogText().includes("Pay SGD 436.00"));

    stored = { ...stored, total: 421, points_spent: 1500 };
    await nextPoll();
    await until(() => dialogText().includes("Pay SGD 421.00"));
    expect(dialogText()).not.toContain("SGD 436.00");
    expect(dialogText()).toContain("The customer used 1,500 points");
  });
});
