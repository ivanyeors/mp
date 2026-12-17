import { describe, expect, it } from "vitest";
import { rowDropReason } from "@/lib/results/drop-reason";
import { dropRuleMatrix } from "@/lib/results/__tests__/drop-rule-matrix";
import { dropReason } from "./crm.mjs";

describe("the preview's Customer overview drops Results by the same rule as the Results list", () => {
  it("agrees with rowDropReason on every row of the drop-rule matrix", () => {
    const now = new Date("2026-12-17T08:00:00Z");
    const rows = dropRuleMatrix(now);
    const disagreements = rows.filter((r) => dropReason(r) !== (rowDropReason(r, now)?.kind ?? null));
    expect(disagreements).toEqual([]);
    expect(rows.some((r) => dropReason(r) !== null)).toBe(true);
  });
});
