import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CounterPayError,
  PAID_COLLECT_LATER,
  PAID_HAND_OVER,
  PAID_SHIPPED,
  counterOrderState,
  counterPayBody,
  counterShippingAmount,
  freshCustomisationUrl,
  paysAtTheCounter,
  requestCounterPay,
  shippedMethodsOnly,
} from "../counter-pay";

const STAFF = { staff: true, takesPayment: true, reopened: false, assistLink: false, partner: false };

describe("who pays at the counter", () => {
  it("a signed-in Staff member on a new customisation", () => {
    expect(paysAtTheCounter(STAFF)).toBe(true);
  });

  it.each([
    ["a guest", { staff: false }],
    ["Staff who can see Results but not take payment (no orders permission)", { takesPayment: false }],
    ["a partner", { partner: true }],
    ["an Assist-link customisation", { assistLink: true }],
    ["a reopened Result (Staff edit or customer finish)", { reopened: true }],
  ])("not %s", (_who, change) => {
    expect(paysAtTheCounter({ ...STAFF, ...change })).toBe(false);
  });
});

describe("the Pay request body", () => {
  const hold = {
    email: "ada@x.test",
    handover: true,
    deferred: false,
    partnerAssistCode: "P1",
    shippingMethodId: "m-1",
    shippingAddress: { recipient: "Ada", line1: "1 Road" },
    assistFilling: { placements: [{ item_id: 9 }], templateId: 3 },
  };

  it("Self-collect sends the studio and no address, shipping option, card or partner fields", () => {
    const body = counterPayBody(hold, { fulfilment: "self_collect", studioId: "studio-1" }, "link");
    expect(body).toMatchObject({ pay: "link", fulfilment: "self_collect", collectLocationId: "studio-1", email: "ada@x.test" });
    for (const key of ["shippingMethodId", "shippingAddress", "handover", "deferred", "partnerAssistCode"]) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it("Ship keeps the address and shipping option, and sends no studio", () => {
    const body = counterPayBody(hold, { fulfilment: "ship", studioId: "studio-1" }, "link");
    expect(body).toMatchObject({ pay: "link", fulfilment: "ship", shippingMethodId: "m-1", shippingAddress: hold.shippingAddress });
    expect(body).not.toHaveProperty("collectLocationId");
    expect(body).not.toHaveProperty("handover");
  });

  it("always carries the mix the configurator shows", () => {
    expect(counterPayBody(hold, { fulfilment: "self_collect", studioId: "s" }, "link").assistFilling).toEqual(hold.assistFilling);
  });
});

describe("Pay in-store", () => {
  const hold = { email: "ada@x.test", handover: true, shippingMethodId: "m-1", shippingAddress: { line1: "1 Road" } };
  const made = {
    ok: true,
    order: { id: "order-1", order_number: "MP-1", total: 436 },
    link: null,
    emailed: null,
  };
  const answer = (status: number, json: unknown) =>
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(json), { status }));
  const sent = () => JSON.parse(String((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body));

  afterEach(() => vi.restoreAllMocks());

  it("asks for in_store, with the same fulfilment choice as Pay", () => {
    const body = counterPayBody(hold, { fulfilment: "self_collect", studioId: "studio-1" }, "in_store");
    expect(body).toMatchObject({ pay: "in_store", fulfilment: "self_collect", collectLocationId: "studio-1" });
    expect(body).not.toHaveProperty("shippingAddress");
    const shipped = counterPayBody(hold, { fulfilment: "ship", studioId: "studio-1" }, "in_store");
    expect(shipped).toMatchObject({ pay: "in_store", fulfilment: "ship", shippingMethodId: "m-1" });
    expect(shipped).not.toHaveProperty("collectLocationId");
  });

  it("takes Staff to the new Order: no link is expected or opened", async () => {
    answer(201, made);
    const out = await requestCounterPay(hold, { fulfilment: "self_collect", studioId: "studio-1" }, "SGD", "in_store");
    expect(out).toEqual({ inStoreOrderId: "order-1" });
    expect(sent().pay).toBe("in_store");
  });

  it("Pay still needs the link it shows as a QR", async () => {
    answer(201, made);
    await expect(
      requestCounterPay(hold, { fulfilment: "self_collect", studioId: "studio-1" }, "SGD", "link"),
    ).rejects.toThrow("no payment link");
  });

  it("an Order that failed after the Result was submitted says so, so the configurator stops autosaving to it", async () => {
    answer(409, { error: "The total is below the S$1.00 Stripe can take.", resultId: "r-1" });
    const failed = await requestCounterPay(hold, { fulfilment: "self_collect", studioId: "s" }, "SGD", "in_store").catch((e) => e);
    expect(failed).toBeInstanceOf(CounterPayError);
    expect(failed).toMatchObject({ message: "The total is below the S$1.00 Stripe can take.", resultSubmitted: true });

    vi.restoreAllMocks();
    answer(400, { error: "Pick one of our studios with an address." });
    const refused = await requestCounterPay(hold, { fulfilment: "self_collect", studioId: "s" }, "SGD", "in_store").catch((e) => e);
    expect(refused).toMatchObject({ resultSubmitted: false });
  });

  it.each(["link", "in_store"] as const)("%s after the other button made the Order goes to that Order", async (method) => {
    answer(409, { error: "This customisation already has an order waiting for payment.", orderId: "order-1" });
    const out = await requestCounterPay(hold, { fulfilment: "self_collect", studioId: "studio-1" }, "SGD", method);
    expect(out).toEqual({ waitingOrderId: "order-1" });
  });
});

describe("the total and shipping options at the counter", () => {
  it("Self-collect has no shipping; Ship adds the quoted shipping", () => {
    expect(counterShippingAmount("self_collect", 12)).toBe(0);
    expect(counterShippingAmount("ship", 12)).toBe(12);
    expect(counterShippingAmount("ship", null)).toBeNull();
  });

  it("Ship offers no self-collect shipping option: Self-collect is its own choice", () => {
    const rows = [{ id: "courier" }, { id: "studio", collect_location: { id: "s" } }];
    expect(shippedMethodsOnly({ country: "SG", rows }).rows.map((r) => r.id)).toEqual(["courier"]);
  });
});

describe("the Staff device's end screen comes from the Order", () => {
  const order = { status: "pending", paid_at: null, hand_over_on_payment: true, shipping_address: { collect_location: { id: "s", name: "Studio" } } };

  it("waits while the Order is unpaid, even one that will be handed over", () => {
    expect(counterOrderState(null)).toEqual({ kind: "waiting" });
    expect(counterOrderState(order)).toEqual({ kind: "waiting" });
  });

  it("Self-collect handed over at payment", () => {
    expect(counterOrderState({ ...order, status: "delivered", paid_at: "2026-12-16T10:00:00Z" })).toEqual({ kind: "paid", wording: PAID_HAND_OVER });
  });

  it("a Pre-order Self-collect", () => {
    expect(
      counterOrderState({ ...order, status: "confirmed", paid_at: "2026-12-16T10:00:00Z", hand_over_on_payment: false }),
    ).toEqual({ kind: "paid", wording: PAID_COLLECT_LATER });
  });

  it("Ship", () => {
    expect(
      counterOrderState({
        status: "confirmed",
        paid_at: "2026-12-16T10:00:00Z",
        hand_over_on_payment: false,
        shipping_address: { recipient: "Ada", line1: "1 Road" },
      }),
    ).toEqual({ kind: "paid", wording: PAID_SHIPPED });
  });

  it("an Order cancelled before payment is not shown as paid", () => {
    expect(counterOrderState({ ...order, status: "cancelled" }).kind).toBe("closed");
  });

  it("says the three wordings the issue names", () => {
    expect([PAID_HAND_OVER, PAID_COLLECT_LATER, PAID_SHIPPED]).toEqual([
      "Paid. Hand over the pillow.",
      "Paid. We'll tell the customer when it's ready to collect.",
      "Paid. This order will be shipped.",
    ]);
  });
});

describe("Start a new customisation from the waiting panel", () => {
  it("keeps the Partner and Assist link, and drops everything tied to the waiting Result", () => {
    expect(
      freshCustomisationUrl("/en-sg/mp-config", "?partner=CLINIC1&assist=ST01&result=r-1&token=t&draft=d&edit=1&hold_cancelled=1"),
    ).toBe("/en-sg/mp-config?partner=CLINIC1&assist=ST01");
  });

  it("a plain page stays plain", () => {
    expect(freshCustomisationUrl("/en-sg/mbolster-config", "")).toBe("/en-sg/mbolster-config");
    expect(freshCustomisationUrl("/en-sg/mbolster-config", "?result=r-1")).toBe("/en-sg/mbolster-config");
  });
});
