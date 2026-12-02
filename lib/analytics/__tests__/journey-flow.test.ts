import { describe, expect, it } from "vitest";
import {
  FLOW_OTHER,
  buildStepFlow,
  collectFlowPaths,
  flowColumnSummaries,
  flowLinkKey,
  flowNodeDetail,
  flowThrough,
  layoutStepFlow,
  topFlowJourneys,
  type FlowOutcome,
  type FlowPath,
  type FlowVisit,
  type StepFlow,
} from "@/lib/analytics/journey/flow";
import type { PageViewEvent } from "@/lib/analytics/journey/transitions";

function visit(
  id: string,
  source: string | null,
  outcome: FlowOutcome,
  pages: string[],
): { visit: FlowVisit; events: PageViewEvent[] } {
  return {
    visit: { id, entrySource: source, outcome },
    events: pages.map((path, i) => ({
      visitId: id,
      path,
      occurredAt: `2026-11-01T00:00:${String(i).padStart(2, "0")}Z`,
    })),
  };
}

function collect(rows: ReturnType<typeof visit>[], maxSteps?: number) {
  return collectFlowPaths(
    rows.map((r) => r.visit),
    rows.flatMap((r) => r.events).reverse(),
    maxSteps,
  );
}

function path(source: string, pages: string[], outcome: FlowOutcome, count: number): FlowPath {
  return { source, pages, cut: false, outcome, count };
}

function assertConserved(flow: StepFlow) {
  for (const column of flow.columns) {
    for (const node of column.nodes) {
      const inbound = flow.links.filter((l) => l.to === node.id).reduce((s, l) => s + l.value, 0);
      const outbound = flow.links
        .filter((l) => l.from === node.id)
        .reduce((s, l) => s + l.value, 0);
      const stubs = Object.values(node.stubs).reduce((s, n) => s + (n ?? 0), 0);
      const first = column.index === 0;
      const last = column.index === flow.columns.length - 1;
      if (flow.direction === "entry") {
        if (!first) expect(inbound, `${node.id} in`).toBe(node.value);
        expect(outbound + stubs, `${node.id} out`).toBe(node.value);
      } else {
        if (!last) expect(outbound, `${node.id} out`).toBe(node.value);
        expect(inbound + stubs, `${node.id} in`).toBe(node.value);
      }
    }
  }
}

describe("collectFlowPaths", () => {
  it("orders page views by time, folds reloads and counts identical visits once each", () => {
    const paths = collect([
      visit("a", "www.google.com", "dropoff", ["/", "/", "/shop"]),
      visit("b", "www.google.com", "dropoff", ["/", "/shop"]),
      visit("c", null, "open", ["/shop"]),
      visit("no-views", "Direct", "dropoff", []),
    ]);
    expect(paths.visits).toBe(3);
    expect(paths.fromEntry).toEqual([
      { source: "www.google.com", pages: ["/", "/shop"], cut: false, outcome: "dropoff", count: 2 },
      { source: "Direct", pages: ["/shop"], cut: false, outcome: "open", count: 1 },
    ]);
    expect(paths.toExit).toEqual(paths.fromEntry);
  });

  it("keeps the first pages for the entry view and the last pages for the exit view", () => {
    const paths = collect([visit("a", "Direct", "dropoff", ["/", "/a", "/b", "/c"])], 2);
    expect(paths.fromEntry[0]).toMatchObject({ pages: ["/", "/a"], cut: true });
    expect(paths.toExit[0]).toMatchObject({ pages: ["/b", "/c"], cut: true });
  });
});

describe("buildStepFlow, from entry", () => {
  const paths = [
    path("www.google.com", ["/", "/shop", "/"], "dropoff", 4),
    path("www.google.com", ["/"], "dropoff", 6),
    path("Direct", ["/shop", "/mp-config"], "converted", 2),
    path("Direct", ["/shop"], "open", 1),
  ];
  const flow = buildStepFlow(paths, { direction: "entry", steps: 3, topN: 5 });

  it("lays the Entry source first and one column per step", () => {
    expect(flow.total).toBe(13);
    expect(flow.columns.map((c) => c.kind)).toEqual(["source", "page", "page", "page"]);
    expect(flow.columns.map((c) => c.total)).toEqual([13, 13, 6, 4]);
    assertConserved(flow);
  });

  it("puts a page a Visit returns to in the later step as well, never as a back-edge", () => {
    expect(flow.columns[1]!.nodes.map((n) => [n.key, n.value])).toEqual([
      ["/", 10],
      ["/shop", 3],
    ]);
    expect(flow.columns[3]!.nodes.map((n) => [n.key, n.value])).toEqual([["/", 4]]);
    for (const link of flow.links) {
      const from = Number(link.from.split("|")[0]);
      const to = Number(link.to.split("|")[0]);
      expect(to).toBe(from + 1);
    }
  });

  it("ends each Visit on the node where it ended, by outcome", () => {
    expect(flow.columns[1]!.nodes[0]!.stubs).toEqual({ dropoff: 6 });
    expect(flow.columns[1]!.nodes[1]!.stubs).toEqual({ open: 1 });
    expect(flow.columns[2]!.nodes.find((n) => n.key === "/mp-config")!.stubs).toEqual({
      converted: 2,
    });
    expect(flowColumnSummaries(flow).map((c) => [c.left, c.leftPct])).toEqual([
      [0, 0],
      [6, 46],
      [0, 0],
      [4, 100],
    ]);
  });

  it("marks a Visit that goes on past the last step as more, not as a Drop-off", () => {
    const short = buildStepFlow(paths, { direction: "entry", steps: 2, topN: 5 });
    expect(short.columns).toHaveLength(3);
    expect(short.columns[2]!.nodes.find((n) => n.key === "/shop")!.stubs).toEqual({ more: 4 });
    expect(flowColumnSummaries(short)[2]!.left).toBe(0);
    assertConserved(short);
  });
});

describe("buildStepFlow, to exit", () => {
  const paths = [
    path("www.google.com", ["/", "/shop", "/checkout"], "converted", 2),
    path("Direct", ["/shop", "/"], "dropoff", 3),
    path("Direct", ["/"], "dropoff", 5),
  ];
  const flow = buildStepFlow(paths, { direction: "exit", steps: 2, topN: 5 });

  it("lays the last page beside the outcome and earlier pages to its left", () => {
    expect(flow.columns.map((c) => [c.kind, c.depth])).toEqual([
      ["page", 2],
      ["page", 1],
      ["outcome", 0],
    ]);
    expect(flow.columns[1]!.nodes.map((n) => [n.key, n.value])).toEqual([
      ["/", 8],
      ["/checkout", 2],
    ]);
    expect(flow.columns[2]!.nodes.map((n) => [n.key, n.value])).toEqual([
      ["dropoff", 8],
      ["converted", 2],
    ]);
    assertConserved(flow);
  });

  it("says where a journey started, and which ones began before the first column", () => {
    const last = flow.columns[1]!.nodes;
    expect(last.find((n) => n.key === "/")!.stubs).toEqual({ start: 5 });
    const cutShop = flow.columns[0]!.nodes.find((n) => n.key === "/shop")!;
    expect(cutShop.value).toBe(5);
    expect(cutShop.stubs).toEqual({ start: 3, more: 2 });
  });
});

describe("top N and Other", () => {
  const paths = ["/a", "/b", "/c", "/d", "/e"].map((page, i) =>
    path("Direct", [page], "dropoff", 10 - i),
  );

  it("folds the tail into one Other node that keeps its members", () => {
    const flow = buildStepFlow(paths, { direction: "entry", steps: 1, topN: 2 });
    const landing = flow.columns[1]!.nodes;
    expect(landing.map((n) => [n.key, n.value])).toEqual([
      ["/a", 10],
      ["/b", 9],
      [FLOW_OTHER, 21],
    ]);
    expect(landing[2]!.members).toEqual([
      { key: "/c", count: 8 },
      { key: "/d", count: 7 },
      { key: "/e", count: 6 },
    ]);
    assertConserved(flow);
  });

  it("does not make an Other node for a single leftover page", () => {
    const flow = buildStepFlow(paths, { direction: "entry", steps: 1, topN: 4 });
    expect(flow.columns[1]!.nodes.map((n) => n.key)).toEqual(["/a", "/b", "/c", "/d", "/e"]);
  });

  it("shows an expanded node as its top entries with shares and counts the rest", () => {
    const flow = buildStepFlow(paths, { direction: "entry", steps: 1, topN: 1 });
    const other = flow.columns[1]!.nodes.find((n) => n.other)!;
    const detail = flowNodeDetail(flow, other.id, 2)!;
    expect(detail.members.rows.map((r) => [r.key, r.count, r.pct])).toEqual([
      ["/b", 9, 30],
      ["/c", 8, 27],
    ]);
    expect(detail.members.more).toBe(2);
    expect(detail.members.moreCount).toBe(13);
  });
});

describe("following the Visits through one node", () => {
  const paths = [
    path("www.google.com", ["/", "/shop"], "dropoff", 10),
    path("Direct", ["/blog", "/shop", "/mp-config"], "converted", 4),
    path("Direct", ["/blog", "/faq"], "dropoff", 6),
  ];
  const flow = buildStepFlow(paths, { direction: "entry", steps: 3, topN: 5 });
  const id = (col: number, key: string) => `${col}|${key}`;

  it("carries only the Visits that pass through it, on every link they took", () => {
    const viaHome = flowThrough(flow, id(1, "/"));
    expect(viaHome.total).toBe(10);
    expect(viaHome.nodes.get(id(2, "/shop"))).toBe(10);
    expect(viaHome.links.get(flowLinkKey({ from: id(2, "/shop"), to: id(3, "/mp-config") }))).toBe(
      undefined,
    );
    expect(viaHome.stubs.get(id(2, "/shop"))).toEqual({ dropoff: 10 });

    const viaShop = flowThrough(flow, id(2, "/shop"));
    expect(viaShop.total).toBe(14);
    expect(viaShop.links.get(flowLinkKey({ from: id(1, "/blog"), to: id(2, "/shop") }))).toBe(4);
    expect(viaShop.nodes.get(id(0, "Direct"))).toBe(4);
    expect(viaShop.nodes.has(id(2, "/faq"))).toBe(false);
  });

  it("lists where a node's Visits came from and went next, with shares of that node", () => {
    const detail = flowNodeDetail(flow, id(2, "/shop"))!;
    expect(detail.sharePct).toBe(70);
    expect(detail.inbound.rows.map((r) => [r.key, r.count, r.pct])).toEqual([
      ["/", 10, 71],
      ["/blog", 4, 29],
    ]);
    expect(detail.outbound.rows.map((r) => [r.kind, r.key, r.count, r.pct])).toEqual([
      ["stub", "dropoff", 10, 71],
      ["page", "/mp-config", 4, 29],
    ]);
  });

  it("ranks whole journeys, overall and through one node", () => {
    expect(topFlowJourneys(flow, null, 2).map((j) => [j.count, j.pct, j.stub])).toEqual([
      [10, 50, "dropoff"],
      [6, 30, "dropoff"],
    ]);
    const viaBlog = topFlowJourneys(flow, id(1, "/blog"));
    expect(viaBlog.map((j) => [j.steps.map((s) => s.key).join(" > "), j.pct])).toEqual([
      ["Direct > /blog > /faq", 60],
      ["Direct > /blog > /shop > /mp-config", 40],
    ]);
  });
});

describe("layoutStepFlow", () => {
  const paths = [
    path("www.google.com", ["/", "/shop"], "dropoff", 90),
    path("Direct", ["/a"], "dropoff", 1),
    path("Direct", ["/b"], "dropoff", 1),
    path("Direct", ["/c", "/shop"], "open", 8),
  ];
  const flow = buildStepFlow(paths, { direction: "entry", steps: 2, topN: 5 });
  const opts = {
    width: 900,
    top: 40,
    bottom: 12,
    padLeft: 8,
    labelWidth: 150,
    nodeWidth: 10,
    barArea: 300,
    minBar: 2,
    minRow: 34,
    rowGap: 8,
    minColumnGap: 170,
  };
  const layout = layoutStepFlow(flow, opts);

  it("gives every node a row tall enough for its label, so small nodes never overlap", () => {
    for (const column of flow.columns) {
      const boxes = column.nodes.map((n) => layout.nodes.get(n.id)!);
      for (let i = 1; i < boxes.length; i++) {
        expect(boxes[i]!.y - boxes[i - 1]!.y).toBeGreaterThanOrEqual(opts.minRow + opts.rowGap);
      }
      for (const box of boxes) expect(box.y + box.slotH).toBeLessThanOrEqual(layout.height);
    }
  });

  it("keeps bar height in proportion and stacks a node's segments inside its bar", () => {
    const home = layout.nodes.get("1|/")!;
    expect(home.h).toBeCloseTo(270, 5);
    for (const box of layout.nodes.values()) {
      const sum = box.segments.reduce((s, seg) => s + seg.h, 0);
      expect(sum).toBeCloseTo(box.h, 5);
    }
    const shop = layout.nodes.get("2|/shop")!;
    expect(shop.segments.map((s) => s.kind)).toEqual(["open", "dropoff"]);
  });

  it("widens to scroll instead of squeezing columns below the minimum gap", () => {
    const narrow = layoutStepFlow(flow, { ...opts, width: 320 });
    expect(narrow.columnGap).toBe(opts.minColumnGap);
    expect(narrow.width).toBeGreaterThan(320);
    expect(layout.width).toBeCloseTo(900, 5);
  });
});
