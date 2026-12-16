import { describe, expect, it } from "vitest";

import { checkoutState } from "@/lib/stripe/close-checkout";

describe("what a Checkout means for its Order", () => {
  it.each([
    ["open", "unpaid", "pending", "open"],
    ["expired", "unpaid", "pending", "closed"],
    ["complete", "paid", "pending", "taking_money"],
    ["complete", "paid", "payment_failed", "taking_money"],
    ["complete", "no_payment_required", "payment_failed", "taking_money"],
    ["complete", "unpaid", "pending", "taking_money"],
    ["complete", "unpaid", "payment_failed", "closed"],
  ] as const)("%s and %s on a %s Order is %s", (status, payment_status, orderStatus, expected) => {
    expect(checkoutState({ status, payment_status }, orderStatus)).toBe(expected);
  });
});
