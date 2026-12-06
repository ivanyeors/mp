import { describe, expect, it } from "vitest";
import {
  countBuckets,
  entryBuckets,
  groupPairs,
  productLabel,
  standsAloneAsCompanion,
  type QueueMember,
  type QueueRow,
} from "../queue-pairs";
import type { ResultStage } from "../result-stage";

type Row = QueueRow & { name: string };

const member = (row: Partial<Row> & { id: string }, stage: ResultStage): QueueMember<Row> => ({
  row: { name: row.id, product_type: "pillow", status: "held", paired_build_id: null, ...row },
  stage,
});

const anchor = (status: string, stage: ResultStage) =>
  member({ id: "a", paired_build_id: "a", status }, stage);
const companion = (status: string, stage: ResultStage, id = "b") =>
  member({ id, paired_build_id: "a", status, product_type: "bolster" }, stage);

describe("groupPairs", () => {
  it("shows a Paired build as one entry led by the anchor", () => {
    const entries = groupPairs([companion("held", "needs_assign"), anchor("held", "needs_assign")]);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.lead.row.id).toBe("a");
    expect(entries[0]!.companion?.row.id).toBe("b");
  });

  it("leaves unpaired Results as their own entries", () => {
    const entries = groupPairs([
      member({ id: "x" }, "needs_assign"),
      member({ id: "y", product_type: "bolster" }, "needs_assign"),
    ]);
    expect(entries.map((e) => [e.lead.row.id, e.companion])).toEqual([
      ["x", null],
      ["y", null],
    ]);
  });

  it("puts a pair with mixed stages in both tabs, counted once in each", () => {
    const entries = groupPairs([
      anchor("assigned", "awaiting_customer"),
      companion("held", "needs_assign"),
      member({ id: "solo" }, "needs_assign"),
    ]);
    expect(entries).toHaveLength(2);
    expect([...entryBuckets(entries[0]!)].sort()).toEqual(["awaiting_customer", "needs_assign"]);
    const counts = countBuckets(entries);
    expect(counts.needs_assign).toBe(2);
    expect(counts.awaiting_customer).toBe(1);
    expect(counts.closed).toBe(0);
  });

  it("counts a pair whose builds share a stage once, not twice", () => {
    const counts = countBuckets(groupPairs([anchor("held", "needs_assign"), companion("held", "needs_assign")]));
    expect(counts.needs_assign).toBe(1);
  });

  it("keeps a companion whose anchor is not loaded as its own row", () => {
    const entries = groupPairs([companion("held", "needs_assign")]);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.lead.row.id).toBe("b");
    expect(entries[0]!.companion).toBeNull();
    expect(standsAloneAsCompanion(entries[0]!)).toBe(true);
  });

  it.each(["cancelled", "declined", "expired"])(
    "does not let a %s companion hide or distort the live anchor",
    (status) => {
      const entries = groupPairs([anchor("held", "needs_assign"), companion(status, "closed")]);
      expect(entries).toHaveLength(2);
      const anchorEntry = entries.find((e) => e.lead.row.id === "a")!;
      expect(anchorEntry.companion).toBeNull();
      expect([...entryBuckets(anchorEntry)]).toEqual(["needs_assign"]);
      expect(countBuckets(entries)).toMatchObject({ needs_assign: 1, closed: 1 });
    },
  );

  it("pairs the live companion when an earlier one was dropped", () => {
    const entries = groupPairs([
      anchor("held", "needs_assign"),
      companion("cancelled", "closed", "old"),
      companion("held", "needs_assign", "new"),
    ]);
    const anchorEntry = entries.find((e) => e.lead.row.id === "a")!;
    expect(anchorEntry.companion?.row.id).toBe("new");
    expect(entries.map((e) => e.lead.row.id).sort()).toEqual(["a", "old"]);
  });

  it("keeps a pair that ended together as one row", () => {
    const entries = groupPairs([anchor("cancelled", "closed"), companion("cancelled", "closed")]);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.companion?.row.id).toBe("b");
  });

  it("does not mark a pair's lead as a companion standing alone", () => {
    const [entry] = groupPairs([anchor("held", "needs_assign"), companion("held", "needs_assign")]);
    expect(standsAloneAsCompanion(entry!)).toBe(false);
  });
});

describe("productLabel", () => {
  it("names the product from product_type", () => {
    expect(productLabel({ product_type: "bolster" })).toBe("Mbolster");
    expect(productLabel({ product_type: "pillow" })).toBe("Mpillow");
    expect(productLabel({ product_type: null })).toBe("Mpillow");
  });
});
