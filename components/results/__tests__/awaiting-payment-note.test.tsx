import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AwaitingPaymentBadge, AwaitingPaymentNote, resultAwaitsPayment } from "../awaiting-payment-note";

describe("a Result whose Order waits for payment", () => {
  it("is awaiting payment only while it is awaiting_payment with an Order", () => {
    expect(resultAwaitsPayment({ status: "awaiting_payment", order_id: "order-1" })).toBe(true);
    expect(resultAwaitsPayment({ status: "awaiting_payment", order_id: null })).toBe(false);
    expect(resultAwaitsPayment({ status: "captured", order_id: "order-1" })).toBe(false);
    expect(resultAwaitsPayment({ status: "held", order_id: null })).toBe(false);
  });

  it("says Awaiting payment and links its Order", () => {
    expect(renderToStaticMarkup(<AwaitingPaymentBadge />)).toContain("Awaiting payment");
    const html = renderToStaticMarkup(
      <AwaitingPaymentNote orderHref="/en-sg/settings/orders/order-1" orderNumber="MP-20261216-0001" />,
    );
    expect(html).toContain('href="/en-sg/settings/orders/order-1"');
    expect(html).toContain("Order MP-20261216-0001");
    expect(html).toContain("can be paid again");
  });
});
