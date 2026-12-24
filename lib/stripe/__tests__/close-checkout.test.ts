import { describe, expect, it } from "vitest";

import { checkoutPaymentFailed, checkoutState } from "@/lib/stripe/close-checkout";

const intent = (status: string) => ({ id: "pi_1", status }) as never;

describe("what a Checkout means for its Order, from its own payment", () => {
  it.each([
    ["open", "unpaid", null, "open"],
    ["expired", "unpaid", null, "closed"],
    ["complete", "paid", intent("succeeded"), "taking_money"],
    ["complete", "no_payment_required", null, "taking_money"],
    ["complete", "unpaid", intent("processing"), "taking_money"],
    ["complete", "unpaid", intent("requires_action"), "taking_money"],
    ["complete", "unpaid", "pi_not_expanded", "taking_money"],
    ["complete", "unpaid", null, "taking_money"],
    ["complete", "unpaid", intent("requires_payment_method"), "closed"],
    ["complete", "unpaid", intent("canceled"), "closed"],
  ] as const)("%s, %s, intent %o is %s", (status, payment_status, payment_intent, expected) => {
    expect(checkoutState({ status, payment_status, payment_intent })).toBe(expected);
  });
});

describe("a payment that came back failed while its Checkout is still open", () => {
  it.each([
    ["open", intent("requires_payment_method"), true],
    ["open", intent("canceled"), true],
    ["open", intent("processing"), false],
    ["open", intent("requires_action"), false],
    ["open", intent("succeeded"), false],
    ["open", null, false],
    ["open", "pi_1", false],
    ["complete", intent("requires_payment_method"), false],
    ["expired", intent("canceled"), false],
  ] as const)("%s with %o: %s", (status, payment_intent, failed) => {
    expect(checkoutPaymentFailed({ status, payment_intent } as never)).toBe(failed);
  });
});
