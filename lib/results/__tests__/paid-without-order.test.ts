import { describe, expect, it } from "vitest";
import { paidWithoutOrder, type IntentFacts, type UnsettledResult } from "../paid-without-order";

const result = (id: string, over: Partial<UnsettledResult> = {}): UnsettledResult => ({
  id,
  status: "assigned",
  order_id: null,
  paired_build_id: null,
  payment_intent_id: `pi_${id}`,
  topup_payment_intent_id: null,
  customer_email: `${id}@x.test`,
  final_amount: 300,
  currency: "SGD",
  last_moved_at: "2026-12-01T00:00:00Z",
  ...over,
});

const paid = (cents: number): IntentFacts => ({ status: "succeeded", amount_received: cents, currency: "sgd" });

describe("Customers charged with no Order (the slice 08 report)", () => {
  it("lists assigned, expired and accepted Results whose payment succeeded and that have no Order", () => {
    const rows = [
      result("assigned"),
      result("expired", { status: "expired" }),
      result("accepted", { status: "accepted" }),
      result("held", { status: "held" }),
      result("declined", { status: "declined" }),
      result("linked", { status: "accepted", order_id: "o-1" }),
      result("unpaid"),
      result("nohold", { payment_intent_id: null }),
    ];
    const intents = new Map<string, IntentFacts>([
      ["pi_assigned", paid(30000)],
      ["pi_expired", paid(30000)],
      ["pi_accepted", paid(25050)],
      ["pi_held", paid(30000)],
      ["pi_declined", paid(30000)],
      ["pi_linked", paid(30000)],
      ["pi_unpaid", { status: "requires_capture", amount_received: 0, currency: "sgd" }],
    ]);
    const found = paidWithoutOrder(rows, intents, new Map());
    expect(found.map((f) => f.resultId)).toEqual(["assigned", "expired", "accepted"]);
    expect(found[2]).toMatchObject({ taken: 250.5, currency: "SGD", intentId: "pi_accepted", orderCarryingPayment: null });
  });

  it("reads a Balance payment when there is no hold", () => {
    const rows = [result("topup", { payment_intent_id: null, topup_payment_intent_id: "pi_bal" })];
    const found = paidWithoutOrder(rows, new Map([["pi_bal", paid(30000)]]), new Map());
    expect(found).toEqual([expect.objectContaining({ resultId: "topup", intentId: "pi_bal" })]);
  });

  it("lists a Paired build once, under its Mpillow", () => {
    const rows = [
      result("mate", { paired_build_id: "anchor", payment_intent_id: "pi_pair", status: "expired" }),
      result("anchor", { paired_build_id: "anchor", payment_intent_id: "pi_pair", status: "expired" }),
    ];
    const found = paidWithoutOrder(rows, new Map([["pi_pair", paid(60000)]]), new Map());
    expect(found.map((f) => f.resultId)).toEqual(["anchor"]);
  });

  it("names an Order that already carries the payment, so Finish this Order would link it", () => {
    const found = paidWithoutOrder([result("a", { status: "accepted" })], new Map([["pi_a", paid(100)]]), new Map([["pi_a", "MP-0001"]]));
    expect(found[0].orderCarryingPayment).toBe("MP-0001");
  });
});
