import { describe, expect, it } from "vitest";
import {
  countBuckets,
  deleteEffect,
  entryBuckets,
  entryMatches,
  groupPairs,
  pairDeleteWarning,
  productLabel,
  queueCsvRows,
  rowsAfterDelete,
  standsAloneAsCompanion,
  type QueueFilter,
  type QueueMember,
  type QueueRow,
} from "../queue-pairs";
import type { ResultStage, StuckReason } from "../result-stage";
import { rowsToCsv } from "../rows-to-csv";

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

type FullRow = QueueRow & {
  data?: { name?: string } | null;
  source?: string | null;
  customer_email?: string | null;
  order_id?: string | null;
  order_number?: string | null;
  updated_at?: string | null;
  suggested_size?: string | null;
  suggested_tier?: string | null;
  suggested_length?: string | null;
  assigned_length?: string | null;
};
type FullMember = { row: FullRow; stage: ResultStage; stuckReason: StuckReason | null };

const full = (row: Partial<FullRow> & { id: string }, stage: ResultStage = "needs_assign"): FullMember => ({
  row: { product_type: "pillow", status: "held", paired_build_id: null, source: "manual", ...row },
  stage,
  stuckReason: null,
});

const pairEntry = (anchorRow: Partial<FullRow> = {}, companionRow: Partial<FullRow> = {}) => {
  const [entry] = groupPairs<FullRow, FullMember>([
    full({ id: "a", paired_build_id: "a", data: { name: "Hui Min" }, ...anchorRow }),
    full({ id: "b", paired_build_id: "a", product_type: "bolster", data: {}, ...companionRow }),
  ]);
  return entry!;
};

const solo = (row: Partial<FullRow> = {}) =>
  groupPairs<FullRow, FullMember>([full({ id: "s", ...row })])[0]!;

const noFilter: QueueFilter = { search: "", source: "all", order: "all" };

describe("entryMatches", () => {
  it("matches a pair when only the companion matches the source filter", () => {
    const entry = pairEntry({ source: "manual" }, { source: "online_purchase" });
    expect(entryMatches(entry, { ...noFilter, source: "online_purchase" })).toBe(true);
    expect(entryMatches(entry, { ...noFilter, source: "manual" })).toBe(true);
    expect(entryMatches(entry, { ...noFilter, source: "staff_assisted" })).toBe(false);
  });

  it("matches a pair when only the companion has an order", () => {
    const entry = pairEntry({ order_id: null }, { order_id: "o1" });
    expect(entryMatches(entry, { ...noFilter, order: "has_order" })).toBe(true);
    expect(entryMatches(entry, { ...noFilter, order: "no_order" })).toBe(true);
  });

  it("matches a pair when only the companion matches the search", () => {
    const entry = pairEntry({ customer_email: "anchor@example.com" }, { customer_email: "bolster@example.com" });
    expect(entryMatches(entry, { ...noFilter, search: "  BOLSTER@" })).toBe(true);
    expect(entryMatches(entry, { ...noFilter, search: "hui min" })).toBe(true);
    expect(entryMatches(entry, { ...noFilter, search: "nobody" })).toBe(false);
  });

  it("does not match a single Result on a filter it fails", () => {
    expect(entryMatches(solo({ source: "manual" }), { ...noFilter, source: "online_purchase" })).toBe(false);
  });
});

describe("deleting a queue row", () => {
  it("cancels the held companion and releases the hold when the pair's Mpillow is deleted", () => {
    const effect = deleteEffect(pairEntry({ payment_intent_id: "pi_1" }, { payment_intent_id: "pi_1" }));
    expect(effect).toEqual({ deleteId: "a", cancelsId: "b", releasesHold: true });
  });

  it("affects only the row itself for a single Result", () => {
    expect(deleteEffect(solo({ payment_intent_id: "pi_2" }))).toEqual({
      deleteId: "s",
      cancelsId: null,
      releasesHold: false,
    });
  });

  it("leaves the client rows matching the server: anchor gone, companion cancelled and unlinked", () => {
    const rows: FullRow[] = [
      { id: "a", paired_build_id: "a", status: "held", product_type: "pillow" },
      { id: "b", paired_build_id: "a", status: "held", product_type: "bolster" },
      { id: "s", paired_build_id: null, status: "held" },
    ];
    const after = rowsAfterDelete(rows, deleteEffect(pairEntry()));
    expect(after.map((r) => r.id)).toEqual(["b", "s"]);
    expect(after[0]).toMatchObject({ status: "cancelled", paired_build_id: null });
    const regrouped = groupPairs(
      after.map((row) => ({ row, stage: row.status === "cancelled" ? ("closed" as const) : ("needs_assign" as const) })),
    );
    expect(countBuckets(regrouped)).toMatchObject({ needs_assign: 1, closed: 1 });
  });

  it("warns in plain words when a delete would cancel an Mbolster", () => {
    expect(pairDeleteWarning([deleteEffect(pairEntry({ payment_intent_id: "pi_1" }))])).toBe(
      "This Mpillow was bought with an Mbolster. Deleting the Mpillow also cancels its Mbolster and releases the card hold on both.",
    );
    expect(pairDeleteWarning([deleteEffect(solo())])).toBeNull();
    expect(pairDeleteWarning([deleteEffect(solo()), deleteEffect(pairEntry())])).toBe(
      "1 of these is an Mpillow bought with an Mbolster. Deleting it also cancels its Mbolster.",
    );
  });
});

describe("queueCsvRows", () => {
  it("exports one line per build of a selected pair, with product and length", () => {
    const rows = queueCsvRows([
      pairEntry({ suggested_size: "M", suggested_tier: "premium" }, { suggested_length: "medium" }),
    ]);
    expect(rows.map((r) => [r.id, r.product, r.suggested_size ?? null, r.length])).toEqual([
      ["a", "Mpillow", "M", null],
      ["b", "Mbolster", null, "medium"],
    ]);
    expect(rowsToCsv(rows).split("\r\n")).toHaveLength(3);
  });

  it("names a lone Mbolster and its assigned length", () => {
    const row = queueCsvRows([
      solo({ product_type: "bolster", suggested_length: "short", assigned_length: "long" }),
    ])[0];
    expect(row).toMatchObject({ product: "Mbolster", length: "long", stage: "needs_assign" });
  });
});
