import { describe, expect, it } from "vitest";
import { groupPairs } from "../queue-pairs";
import { stageRows, type StageableRow } from "../queue-counts";
import { parseQueueView, queueViewQuery, resultsTabHref, sortEntries, type QueueView } from "../queue-view";

const roundTrip = (query: string) => parseQueueView(new URLSearchParams(queueViewQuery(parseQueueView(new URLSearchParams(query)))));

describe("Results view in the URL", () => {
  it("reads the tab, search, source and order filter, and writes them back unchanged", () => {
    const view: QueueView = { tab: "dropped", search: "mei tan", source: "staff_assisted", order: "has_order" };
    const query = queueViewQuery(view);
    expect(query).toBe("tab=dropped&q=mei+tan&source=staff_assisted&order=has_order");
    expect(parseQueueView(new URLSearchParams(query))).toEqual(view);
  });

  it.each([
    ["tab=waiting", { tab: "waiting", search: "", source: "all", order: "all" }],
    ["tab=archived&order=mismatch", { tab: "archived", search: "", source: "all", order: "mismatch" }],
    ["q=MP-2026&source=manual", { tab: null, search: "MP-2026", source: "manual", order: "all" }],
  ])("%s survives a round trip", (query, view) => {
    expect(roundTrip(query)).toEqual(view);
  });

  it("leaves defaults out of the URL", () => {
    expect(queueViewQuery({ tab: null, search: "", source: "all", order: "all" })).toBe("");
    expect(queueViewQuery({ tab: "to_do", search: "", source: "all", order: "all" })).toBe("tab=to_do");
  });

  it("falls back safely on a value it does not know", () => {
    expect(parseQueueView(new URLSearchParams("tab=shipped&source=shopify&order=lots"))).toEqual({
      tab: null,
      search: "",
      source: "all",
      order: "all",
    });
    expect(parseQueueView(new URLSearchParams("tab=TO_DO")).tab).toBeNull();
    expect(parseQueueView(new URLSearchParams("tab=to_do")).tab).toBe("to_do");
  });

  it("links to one tab", () => {
    expect(resultsTabHref("to_do")).toBe("/settings/results?tab=to_do");
    expect(resultsTabHref("waiting")).toBe("/settings/results?tab=waiting");
  });
});

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

type Row = StageableRow & { card_authorized_at?: string | null };
const row = (id: string, extra: Partial<Row>): Row => ({
  id,
  status: "held",
  source: "online_purchase",
  payment_intent_id: null,
  created_at: ago(1),
  order_id: null,
  paired_build_id: null,
  ...extra,
});

const order = (rows: Row[], tab: Parameters<typeof sortEntries>[1]) =>
  sortEntries(groupPairs(stageRows(rows, new Date())), tab).map((e) => e.lead.row.id);

describe("sort order per tab", () => {
  it("To do: longest-waiting first", () => {
    const rows = [
      row("new", { source: "staff_assisted", created_at: ago(1) }),
      row("old", { source: "staff_assisted", created_at: ago(4) }),
      row("mid", { source: "staff_assisted", created_at: ago(2) }),
    ];
    expect(order(rows, "to_do")).toEqual(["old", "mid", "new"]);
  });

  it("To do: a hold sorts by its end date, which runs from card authorisation, not from when the Result was made", () => {
    const rows = [
      row("made-early-card-late", { payment_intent_id: "pi_1", created_at: ago(5), card_authorized_at: ago(1) }),
      row("made-late-card-early", { payment_intent_id: "pi_2", created_at: ago(3), card_authorized_at: ago(3) }),
    ];
    expect(order(rows, "to_do")).toEqual(["made-late-card-early", "made-early-card-late"]);
  });

  it("Waiting on customer: longest since assigned first, and a hold by its end date", () => {
    const rows = [
      row("assigned-late-hold-ends-soon", {
        status: "assigned",
        payment_intent_id: "pi_a",
        created_at: ago(5),
        assigned_at: ago(0.5),
      }),
      row("assigned-early-hold-ends-later", {
        status: "assigned",
        payment_intent_id: "pi_b",
        created_at: ago(2),
        assigned_at: ago(1.5),
      }),
      row("no-hold-assigned-recently", { status: "assigned", created_at: ago(5), assigned_at: ago(0.2) }),
      row("no-hold-assigned-long-ago", { status: "assigned", created_at: ago(5), assigned_at: ago(4.5) }),
    ];
    expect(order(rows, "waiting")).toEqual([
      "assigned-late-hold-ends-soon",
      "no-hold-assigned-long-ago",
      "assigned-early-hold-ends-later",
      "no-hold-assigned-recently",
    ]);
  });

  it("Done and Dropped: newest first", () => {
    const done = [
      row("paid-old", { status: "captured", created_at: ago(9) }),
      row("paid-new", { status: "captured", created_at: ago(1) }),
      row("paid-mid", { status: "captured", created_at: ago(4) }),
    ];
    expect(order(done, "done")).toEqual(["paid-new", "paid-mid", "paid-old"]);
    const dropped = [
      row("gone-old", { status: "declined", created_at: ago(9) }),
      row("gone-new", { status: "expired", created_at: ago(1) }),
    ];
    expect(order(dropped, "dropped")).toEqual(["gone-new", "gone-old"]);
  });

  it("a Paired build sorts by its most urgent member", () => {
    const rows = [
      row("single", { payment_intent_id: "pi_s", created_at: ago(3) }),
      row("anchor", { payment_intent_id: "pi_p", created_at: ago(1), paired_build_id: "anchor" }),
      row("companion", { payment_intent_id: "pi_p", created_at: ago(5), paired_build_id: "anchor" }),
    ];
    expect(order(rows, "to_do")).toEqual(["anchor", "single"]);
  });
});
