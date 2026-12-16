import { describe, expect, it } from "vitest";

import {
  PAID_COLLECT_LATER,
  PAID_HAND_OVER,
  PAID_SHIPPED,
  counterOrderState,
  counterPayBody,
  counterShippingAmount,
  paysAtTheCounter,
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
    const body = counterPayBody(hold, { fulfilment: "self_collect", studioId: "studio-1" });
    expect(body).toMatchObject({ pay: "link", fulfilment: "self_collect", collectLocationId: "studio-1", email: "ada@x.test" });
    for (const key of ["shippingMethodId", "shippingAddress", "handover", "deferred", "partnerAssistCode"]) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it("Ship keeps the address and shipping option, and sends no studio", () => {
    const body = counterPayBody(hold, { fulfilment: "ship", studioId: "studio-1" });
    expect(body).toMatchObject({ pay: "link", fulfilment: "ship", shippingMethodId: "m-1", shippingAddress: hold.shippingAddress });
    expect(body).not.toHaveProperty("collectLocationId");
    expect(body).not.toHaveProperty("handover");
  });

  it("always carries the mix the configurator shows", () => {
    expect(counterPayBody(hold, { fulfilment: "self_collect", studioId: "s" }).assistFilling).toEqual(hold.assistFilling);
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
