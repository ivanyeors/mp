import { describe, expect, it } from "vitest";
import { RESULT_WORK } from "@/lib/results/staff-work-record";
import { KIND_LABELS, MEASURED_BY_ROWS, MEASURED_BY_WORK, STAFF_WORK_KINDS, WORK_ACTIONS } from "@/lib/staff/work-kinds";

const notWork = new Set<string>(MEASURED_BY_ROWS);
const counted = Object.entries(RESULT_WORK).filter(([action]) => !notWork.has(action));

describe("every Staff work action has a plain-words label and its Kind", () => {
  it.each(counted)("%s", (action, kind) => {
    const entry = (WORK_ACTIONS as Record<string, { kind: string; label: string } | undefined>)[action];
    expect(entry, `${action} has no label in lib/staff/work-kinds.ts`).toBeDefined();
    expect(entry!.label.trim()).not.toBe("");
    expect(entry!.label).not.toMatch(/result\.|_/);
    expect(entry!.kind).toBe(kind);
  });

  it("labels nothing outside the vocabulary", () => {
    expect(Object.keys(WORK_ACTIONS).sort()).toEqual(counted.map(([action]) => action).sort());
  });

  it("gives the Measured by set and change rows no Kind, so they count as nobody's work", () => {
    expect([...notWork].sort()).toEqual(["result.measured_by_change", "result.measured_by_set"]);
    for (const action of notWork) expect(action in RESULT_WORK && !(action in WORK_ACTIONS)).toBe(true);
    expect(MEASURED_BY_WORK).toEqual({ kind: "measured", label: "Measured" });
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
