import { describe, expect, it } from "vitest";
import { RESULT_WORK } from "@/lib/results/staff-work-record";
import { KIND_LABELS, STAFF_WORK_KINDS, WORK_ACTIONS } from "@/lib/staff/work-kinds";

describe("every Staff work action has a plain-words label and its Kind", () => {
  it.each(Object.entries(RESULT_WORK))("%s", (action, kind) => {
    const entry = (WORK_ACTIONS as Record<string, { kind: string; label: string } | undefined>)[action];
    expect(entry, `${action} has no label in lib/staff/work-kinds.ts`).toBeDefined();
    expect(entry!.label.trim()).not.toBe("");
    expect(entry!.label).not.toMatch(/result\.|_/);
    expect(entry!.kind).toBe(kind);
  });

  it("labels nothing outside the vocabulary", () => {
    expect(Object.keys(WORK_ACTIONS).sort()).toEqual(Object.keys(RESULT_WORK).sort());
  });

  it("gives each action its own label", () => {
    const labels = Object.values(WORK_ACTIONS).map((w) => w.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("uses the design's words", () => {
    expect(WORK_ACTIONS["result.assign"].label).toBe("Saved the build");
    expect(WORK_ACTIONS["result.request_payment"].label).toBe("Requested payment");
    expect(WORK_ACTIONS["result.pay_link_made"].label).toBe("Pay: sent the payment link");
    expect(WORK_ACTIONS["result.dropped_by_order_cancel"].label).toBe("Cancelled the unpaid Order");
    expect(STAFF_WORK_KINDS.map((k) => KIND_LABELS[k])).toEqual(["Measured", "Built", "Payment", "Other"]);
  });
});
