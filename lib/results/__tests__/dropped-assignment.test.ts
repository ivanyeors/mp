import { describe, expect, it } from "vitest";
import { rowDropReason } from "../drop-reason";
import { asTheCustomerSees, assignKeepsDropped, awaitsPaymentRequest, hasSavedAssignment } from "../dropped-assignment";
import { bucketFor, resultStage } from "../result-stage";
import { dropRuleMatrix } from "./drop-rule-matrix";

const NOW = new Date("2026-12-19T08:00:00Z");

const bucket = (row: Parameters<typeof resultStage>[0] & { assigned_at: string | null }) =>
  bucketFor({ ...resultStage(row, NOW), ...row, order: row.order ?? null }, NOW);

const saved = { product_type: "pillow", assigned_size: "M", assigned_tier: "premium", assigned_length: null, final_amount: 337 };

describe("Save assignment on a Dropped Result", () => {
  const held = dropRuleMatrix(NOW).filter((r) => r.status === "held");

  it("keeps it in Dropped exactly when the held Result is on Dropped now", () => {
    expect(held.length).toBeGreaterThan(100);
    for (const row of held) {
      expect(assignKeepsDropped(row, NOW), JSON.stringify(row)).toBe(bucket(row) === "dropped");
    }
  });

  it("covers every reason a held Result can be on Dropped", () => {
    const reasons = new Set(held.filter((r) => assignKeepsDropped(r, NOW)).map((r) => rowDropReason(r, NOW)?.label));
    expect([...reasons].sort()).toEqual(["Did not pay", "Left at the card step", "Saved, not bought"]);
  });

  it("never keeps a Result with a card hold in Dropped: it is To do, and Save assignment sends it to the customer", () => {
    for (const row of held.filter((r) => r.payment_intent_id)) {
      expect(assignKeepsDropped(row, NOW), JSON.stringify(row)).toBe(false);
    }
  });

  it("is never a reason for a Result that is not held", () => {
    for (const row of dropRuleMatrix(NOW).filter((r) => r.status !== "held")) {
      expect(assignKeepsDropped(row, NOW)).toBe(false);
    }
  });
});

describe("Request payment on a Dropped Result", () => {
  const dropped = dropRuleMatrix(NOW).filter((r) => assignKeepsDropped(r, NOW));

  it("lands every Dropped Result with a saved build in Waiting on customer", () => {
    const ready = dropped.filter((r) => awaitsPaymentRequest({ ...r, ...saved }, NOW));
    expect(ready.length).toBeGreaterThan(10);
    for (const row of ready) {
      const requested = { ...row, status: "assigned", assigned_at: NOW.toISOString() };
      expect(bucket(requested), JSON.stringify(row)).toBe("waiting");
    }
  });

  it("is not offered before the build is saved, or once a Balance payment was paid", () => {
    for (const row of dropped) {
      expect(awaitsPaymentRequest({ ...row, ...saved, final_amount: null }, NOW)).toBe(false);
      expect(awaitsPaymentRequest({ ...row, ...saved, topup_paid_at: NOW.toISOString() }, NOW)).toBe(false);
    }
  });
});

describe("hasSavedAssignment", () => {
  it("needs a priced size and tier for an Mpillow, a priced length for an Mbolster", () => {
    expect(hasSavedAssignment(saved)).toBe(true);
    expect(hasSavedAssignment({ ...saved, final_amount: null })).toBe(false);
    expect(hasSavedAssignment({ ...saved, assigned_tier: null })).toBe(false);
    expect(hasSavedAssignment({ ...saved, product_type: "bolster" })).toBe(false);
    expect(hasSavedAssignment({ ...saved, product_type: "bolster", assigned_size: null, assigned_tier: null, assigned_length: "medium" })).toBe(true);
  });
});

describe("the customer sees a build only once Request payment sends it", () => {
  const row = { id: "r1", suggested_size: "M", ...saved, assigned_size: "L", assigned_tier: "basic", final_amount: 300 };

  it("hides the build and price Staff saved on a Result still held, and keeps the customer's own suggestion", () => {
    expect(asTheCustomerSees({ ...row, status: "held" })).toEqual({
      ...row,
      status: "held",
      assigned_size: null,
      assigned_tier: null,
      assigned_length: null,
      final_amount: null,
    });
  });

  it("shows it once sent, and after the customer answered or it ran out", () => {
    for (const status of ["assigned", "accepted", "captured", "declined", "expired", "awaiting_payment"]) {
      expect(asTheCustomerSees({ ...row, status })).toEqual({ ...row, status });
    }
  });

  it("adds no field the row did not have", () => {
    expect(Object.keys(asTheCustomerSees({ status: "held", final_amount: 300 }))).toEqual(["status", "final_amount"]);
  });
});
