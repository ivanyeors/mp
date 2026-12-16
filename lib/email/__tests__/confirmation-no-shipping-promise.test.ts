import { describe, expect, it } from "vitest";

import { buildOrderEmailData } from "@/lib/email";
import { renderOrderEmail } from "@/lib/email/templates";

const order = {
  order_number: "1077",
  email: "ada@x.test",
  currency: "SGD",
  subtotal: 400,
  shipping_amount: 0,
  tax_amount: 36,
  discount_amount: 0,
  total: 436,
  order_items: [{ product_title: "Custom Mpillow M premium", quantity: 1, total_price: 400, kind: "goods" }],
};
const studio = {
  recipient: "Ada",
  line1: "1 Studio Rd",
  city: "Singapore",
  postal_code: "111111",
  country: "SG",
  collect_location: { id: "studio-1", name: "Mpillow Studio" },
};
const home = { recipient: "Ada", line1: "1 Road", city: "Singapore", postal_code: "123456", country: "SG" };

const confirmation = (shipping_address: unknown) =>
  renderOrderEmail("order_confirmation", buildOrderEmailData({ ...order, shipping_address } as never));

describe("the order confirmation promises shipping only for an Order that ships", () => {
  it("a shipped Order says it will email when it ships", () => {
    const { text, html } = confirmation(home);
    expect(text).toContain("We'll email you again when it ships.");
    expect(html).toContain("when it ships");
  });

  it.each([
    ["a Self-collect Order", studio],
    ["an Order with no address", null],
  ])("%s makes no shipping or delivery promise", (_why, address) => {
    const { text, html } = confirmation(address);
    expect(text).not.toMatch(/ships|shipping to|deliver/i);
    expect(html).not.toMatch(/when it ships|Shipping to/);
  });

  it("a Self-collect Order names where it is collected", () => {
    expect(confirmation(studio).text).toContain("Collect from Mpillow Studio");
  });
});
