import { normalizeEntrySource } from "./entry-nodes";
import type { PageViewEvent } from "./transitions";

export const FLOW_MAX_STEPS = 6;
export const FLOW_OTHER = "__other__";
export const FLOW_DETAIL_TOP = 5;

export type FlowOutcome = "dropoff" | "converted" | "open";
export type FlowVisit = { id: string; entrySource: string | null; outcome: FlowOutcome };
export type FlowPath = {
  source: string;
  pages: string[];
  cut: boolean;
  outcome: FlowOutcome;
  count: number;
};
export type FlowPaths = { fromEntry: FlowPath[]; toExit: FlowPath[]; visits: number };

function aggregatePaths(rows: Omit<FlowPath, "count">[]): FlowPath[] {
  const byKey = new Map<string, FlowPath>();
  for (const row of rows) {
    const key = [row.source, row.outcome, row.cut ? "1" : "0", ...row.pages].join("\0");
    const hit = byKey.get(key);
    if (hit) hit.count += 1;
    else byKey.set(key, { ...row, count: 1 });
  }
  return [...byKey.values()].sort(
    (a, b) =>
      b.count - a.count ||
      a.source.localeCompare(b.source) ||
      a.pages.join("\0").localeCompare(b.pages.join("\0")) ||
      a.outcome.localeCompare(b.outcome),
  );
}

export function collectFlowPaths(
  visits: FlowVisit[],
  events: PageViewEvent[],
  maxSteps: number = FLOW_MAX_STEPS,
): FlowPaths {
  const byVisit = new Map<string, PageViewEvent[]>();
  for (const e of events) {
    if (!e.path) continue;
    const list = byVisit.get(e.visitId) ?? [];
    list.push(e);
    byVisit.set(e.visitId, list);
  }

  const heads: Omit<FlowPath, "count">[] = [];
  const tails: Omit<FlowPath, "count">[] = [];
  for (const visit of visits) {
    const list = byVisit.get(visit.id);
    if (!list) continue;
    const pages: string[] = [];
    for (const e of [...list].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
      if (pages[pages.length - 1] !== e.path) pages.push(e.path);
    }
    const base = {
      source: normalizeEntrySource(visit.entrySource),
      outcome: visit.outcome,
      cut: pages.length > maxSteps,
    };
    heads.push({ ...base, pages: pages.slice(0, maxSteps) });
    tails.push({ ...base, pages: pages.slice(-maxSteps) });
  }
  return {
    fromEntry: aggregatePaths(heads),
    toExit: aggregatePaths(tails),
    visits: heads.length,
  };
}

export type FlowDirection = "entry" | "exit";
export type FlowStub = FlowOutcome | "more" | "start";
export type FlowNodeKind = "source" | "page" | "outcome";
export type FlowNode = {
  id: string;
  col: number;
  key: string;
  kind: FlowNodeKind;
  other: boolean;
  value: number;
  stubs: Partial<Record<FlowStub, number>>;
  members: { key: string; count: number }[];
};
export type FlowColumn = {
  index: number;
  kind: FlowNodeKind;
  depth: number;
  total: number;
  nodes: FlowNode[];
};
export type FlowLink = { from: string; to: string; value: number };
export type FlowRoute = { nodeIds: string[]; stub: FlowStub; count: number };
export type StepFlow = {
  direction: FlowDirection;
  total: number;
  columns: FlowColumn[];
  links: FlowLink[];
  routes: FlowRoute[];
};

export const FLOW_STUB_ORDER: FlowStub[] = ["start", "more", "open", "converted", "dropoff"];
const OUTCOME_ORDER: FlowOutcome[] = ["dropoff", "converted", "open"];

function bucketTop(
  counts: Map<string, number>,
  topN: number,
): { bucketOf: (key: string) => string; members: { key: string; count: number }[] } {
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (topN <= 0 || ranked.length <= topN + 1) {
    return { bucketOf: (key) => key, members: [] };
  }
  const kept = new Set(ranked.slice(0, topN).map(([key]) => key));
  return {
    bucketOf: (key) => (kept.has(key) ? key : FLOW_OTHER),
    members: ranked.slice(topN).map(([key, count]) => ({ key, count })),
  };
}

export function buildStepFlow(
  paths: FlowPath[],
  opts: { direction: FlowDirection; steps: number; topN: number },
): StepFlow {
  const { direction } = opts;
  const steps = Math.max(1, opts.steps);
  const seqs = paths
    .filter((p) => p.count > 0 && p.pages.length > 0)
    .map((p) => {
      const ordered = direction === "entry" ? p.pages : [...p.pages].reverse();
      const whole = !p.cut && ordered.length <= steps;
      const far: FlowStub = direction === "entry" ? p.outcome : "start";
      return {
        anchor: direction === "entry" ? p.source : p.outcome,
        shown: ordered.slice(0, steps),
        stub: whole ? far : ("more" as FlowStub),
        count: p.count,
      };
    });

  const depthCount = seqs.reduce((max, s) => Math.max(max, s.shown.length), 0);
  const total = seqs.reduce((sum, s) => sum + s.count, 0);
  if (depthCount === 0) return { direction, total: 0, columns: [], links: [], routes: [] };

  const anchorCounts = new Map<string, number>();
  const depthCounts = Array.from({ length: depthCount }, () => new Map<string, number>());
  for (const s of seqs) {
    anchorCounts.set(s.anchor, (anchorCounts.get(s.anchor) ?? 0) + s.count);
    s.shown.forEach((key, i) => {
      depthCounts[i]!.set(key, (depthCounts[i]!.get(key) ?? 0) + s.count);
    });
  }
  const anchorBucket =
    direction === "entry"
      ? bucketTop(anchorCounts, opts.topN)
      : { bucketOf: (key: string) => key, members: [] };
  const depthBuckets = depthCounts.map((counts) => bucketTop(counts, opts.topN));

  const anchorCol = direction === "entry" ? 0 : depthCount;
  const colOfDepth = (i: number) => (direction === "entry" ? i + 1 : depthCount - 1 - i);
  const anchorKind: FlowNodeKind = direction === "entry" ? "source" : "outcome";

  const nodes = new Map<string, FlowNode>();
  const touch = (
    col: number,
    key: string,
    kind: FlowNodeKind,
    members: { key: string; count: number }[],
    count: number,
  ): FlowNode => {
    const id = `${col}|${key}`;
    let node = nodes.get(id);
    if (!node) {
      const other = key === FLOW_OTHER;
      node = { id, col, key, kind, other, value: 0, stubs: {}, members: other ? members : [] };
      nodes.set(id, node);
    }
    node.value += count;
    return node;
  };

  const linkCounts = new Map<string, FlowLink>();
  const routeCounts = new Map<string, FlowRoute>();
  for (const s of seqs) {
    const chain = [
      touch(anchorCol, anchorBucket.bucketOf(s.anchor), anchorKind, anchorBucket.members, s.count),
      ...s.shown.map((key, i) =>
        touch(
          colOfDepth(i),
          depthBuckets[i]!.bucketOf(key),
          "page",
          depthBuckets[i]!.members,
          s.count,
        ),
      ),
    ];
    const last = chain[chain.length - 1]!;
    last.stubs[s.stub] = (last.stubs[s.stub] ?? 0) + s.count;

    const ordered = direction === "entry" ? chain : [...chain].reverse();
    for (let i = 1; i < ordered.length; i++) {
      const from = ordered[i - 1]!.id;
      const to = ordered[i]!.id;
      const key = `${from}>${to}`;
      const link = linkCounts.get(key);
      if (link) link.value += s.count;
      else linkCounts.set(key, { from, to, value: s.count });
    }
    const nodeIds = ordered.map((n) => n.id);
    const routeKey = `${nodeIds.join(">")}#${s.stub}`;
    const route = routeCounts.get(routeKey);
    if (route) route.count += s.count;
    else routeCounts.set(routeKey, { nodeIds, stub: s.stub, count: s.count });
  }

  const columns: FlowColumn[] = [];
  for (let index = 0; index <= depthCount; index++) {
    const colNodes = [...nodes.values()].filter((n) => n.col === index);
    const kind: FlowNodeKind = index === anchorCol ? anchorKind : "page";
    colNodes.sort((a, b) => {
      if (kind === "outcome") {
        return (
          OUTCOME_ORDER.indexOf(a.key as FlowOutcome) - OUTCOME_ORDER.indexOf(b.key as FlowOutcome)
        );
      }
      return (
        Number(a.other) - Number(b.other) || b.value - a.value || a.key.localeCompare(b.key)
      );
    });
    columns.push({
      index,
      kind,
      depth: index === anchorCol ? 0 : direction === "entry" ? index : depthCount - index,
      total: colNodes.reduce((sum, n) => sum + n.value, 0),
      nodes: colNodes,
    });
  }

  return {
    direction,
    total,
    columns,
    links: [...linkCounts.values()].sort(
      (a, b) => b.value - a.value || a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
    ),
    routes: [...routeCounts.values()].sort(
      (a, b) => b.count - a.count || a.nodeIds.join(">").localeCompare(b.nodeIds.join(">")),
    ),
  };
}

export function flowNode(flow: StepFlow, nodeId: string): FlowNode | null {
  for (const column of flow.columns) {
    const hit = column.nodes.find((n) => n.id === nodeId);
    if (hit) return hit;
  }
  return null;
}

export type FlowHighlight = {
  total: number;
  nodes: Map<string, number>;
  links: Map<string, number>;
  stubs: Map<string, Partial<Record<FlowStub, number>>>;
};

export function flowLinkKey(link: { from: string; to: string }): string {
  return `${link.from}>${link.to}`;
}

export function flowStubNodeId(flow: StepFlow, route: FlowRoute): string {
  return flow.direction === "entry"
    ? route.nodeIds[route.nodeIds.length - 1]!
    : route.nodeIds[0]!;
}

export function flowThrough(flow: StepFlow, nodeId: string): FlowHighlight {
  const out: FlowHighlight = { total: 0, nodes: new Map(), links: new Map(), stubs: new Map() };
  for (const route of flow.routes) {
    if (!route.nodeIds.includes(nodeId)) continue;
    out.total += route.count;
    for (let i = 0; i < route.nodeIds.length; i++) {
      const id = route.nodeIds[i]!;
      out.nodes.set(id, (out.nodes.get(id) ?? 0) + route.count);
      if (i === 0) continue;
      const key = flowLinkKey({ from: route.nodeIds[i - 1]!, to: id });
      out.links.set(key, (out.links.get(key) ?? 0) + route.count);
    }
    const stubNode = flowStubNodeId(flow, route);
    const stubs = out.stubs.get(stubNode) ?? {};
    stubs[route.stub] = (stubs[route.stub] ?? 0) + route.count;
    out.stubs.set(stubNode, stubs);
  }
  return out;
}

export type FlowShare = {
  nodeId: string | null;
  key: string;
  kind: FlowNodeKind | "stub";
  count: number;
  pct: number;
};
export type FlowShareList = { rows: FlowShare[]; more: number; moreCount: number };

function pctOf(count: number, total: number): number {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}

function topShares(rows: Omit<FlowShare, "pct">[], total: number, top: number): FlowShareList {
  const ranked = rows
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  const rest = ranked.slice(top);
  return {
    rows: ranked.slice(0, top).map((r) => ({ ...r, pct: pctOf(r.count, total) })),
    more: rest.length,
    moreCount: rest.reduce((sum, r) => sum + r.count, 0),
  };
}

export type FlowNodeDetail = {
  node: FlowNode;
  sharePct: number;
  inbound: FlowShareList;
  outbound: FlowShareList;
  members: FlowShareList;
};

export function flowNodeDetail(
  flow: StepFlow,
  nodeId: string,
  top: number = FLOW_DETAIL_TOP,
): FlowNodeDetail | null {
  const node = flowNode(flow, nodeId);
  if (!node) return null;
  const stubRows = Object.entries(node.stubs).map(([key, count]) => ({
    nodeId: null,
    key,
    kind: "stub" as const,
    count: count ?? 0,
  }));
  const linkRows = (side: "from" | "to") =>
    flow.links
      .filter((l) => l[side === "from" ? "to" : "from"] === nodeId)
      .map((l) => {
        const other = flowNode(flow, l[side])!;
        return { nodeId: other.id, key: other.key, kind: other.kind, count: l.value };
      });
  const inbound = [...linkRows("from"), ...(flow.direction === "exit" ? stubRows : [])];
  const outbound = [...linkRows("to"), ...(flow.direction === "entry" ? stubRows : [])];
  return {
    node,
    sharePct: pctOf(node.value, flow.total),
    inbound: topShares(inbound, node.value, top),
    outbound: topShares(outbound, node.value, top),
    members: topShares(
      node.members.map((m) => ({ nodeId: null, key: m.key, kind: node.kind, count: m.count })),
      node.value,
      top,
    ),
  };
}

export type FlowJourney = {
  steps: { nodeId: string; key: string; kind: FlowNodeKind }[];
  stub: FlowStub;
  count: number;
  pct: number;
};

export function topFlowJourneys(
  flow: StepFlow,
  nodeId: string | null,
  top: number = FLOW_DETAIL_TOP,
): FlowJourney[] {
  const base = nodeId ? (flowNode(flow, nodeId)?.value ?? 0) : flow.total;
  return flow.routes
    .filter((r) => !nodeId || r.nodeIds.includes(nodeId))
    .slice(0, top)
    .map((r) => ({
      steps: r.nodeIds.map((id) => {
        const n = flowNode(flow, id)!;
        return { nodeId: id, key: n.key, kind: n.kind };
      }),
      stub: r.stub,
      count: r.count,
      pct: pctOf(r.count, base),
    }));
}

export type FlowColumnSummary = { index: number; total: number; left: number; leftPct: number };

export function flowColumnSummaries(flow: StepFlow): FlowColumnSummary[] {
  return flow.columns.map((column) => {
    const left =
      column.kind === "page"
        ? column.nodes.reduce((sum, n) => sum + (n.stubs.dropoff ?? 0), 0)
        : 0;
    return { index: column.index, total: column.total, left, leftPct: pctOf(left, column.total) };
  });
}

export type FlowLayoutOptions = {
  width: number;
  top: number;
  bottom: number;
  padLeft: number;
  labelWidth: number;
  nodeWidth: number;
  barArea: number;
  minBar: number;
  minRow: number;
  rowGap: number;
  minColumnGap: number;
};
export type FlowSegment = { kind: "flow" | FlowStub; y: number; h: number };
export type FlowNodeBox = {
  id: string;
  x: number;
  y: number;
  h: number;
  slotH: number;
  segments: FlowSegment[];
};
export type FlowLinkBox = {
  from: string;
  to: string;
  value: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  h: number;
};
export type FlowLayout = {
  width: number;
  height: number;
  columnGap: number;
  columnX: number[];
  nodes: Map<string, FlowNodeBox>;
  links: FlowLinkBox[];
};

export function layoutStepFlow(flow: StepFlow, opts: FlowLayoutOptions): FlowLayout {
  const nCols = flow.columns.length;
  const scale = flow.total > 0 ? opts.barArea / flow.total : 0;
  const gaps = Math.max(1, nCols - 1);
  const fitGap = (opts.width - opts.padLeft - opts.labelWidth - opts.nodeWidth) / gaps;
  const columnGap = Math.max(opts.minColumnGap, fitGap);
  const columnX = flow.columns.map((_, i) => opts.padLeft + i * columnGap);
  const width =
    nCols === 0 ? opts.width : columnX[nCols - 1]! + opts.nodeWidth + opts.labelWidth;

  const nodes = new Map<string, FlowNodeBox>();
  let height = opts.top;
  for (const column of flow.columns) {
    let y = opts.top;
    for (const node of column.nodes) {
      const h = Math.max(opts.minBar, node.value * scale);
      const slotH = Math.max(h, opts.minRow);
      const stubTotal = FLOW_STUB_ORDER.reduce((sum, k) => sum + (node.stubs[k] ?? 0), 0);
      const segments: FlowSegment[] = [];
      let segY = y;
      const push = (kind: FlowSegment["kind"], count: number) => {
        if (count <= 0 || node.value <= 0) return;
        const segH = (count / node.value) * h;
        segments.push({ kind, y: segY, h: segH });
        segY += segH;
      };
      push("flow", node.value - stubTotal);
      for (const kind of FLOW_STUB_ORDER) push(kind, node.stubs[kind] ?? 0);
      nodes.set(node.id, { id: node.id, x: columnX[column.index]!, y, h, slotH, segments });
      y += slotH + opts.rowGap;
    }
    height = Math.max(height, y - opts.rowGap);
  }

  const outOffset = new Map<string, number>();
  const inOffset = new Map<string, number>();
  const yOf = (id: string) => nodes.get(id)?.y ?? 0;
  const boxes = new Map<string, FlowLinkBox>();
  for (const link of flow.links) {
    boxes.set(flowLinkKey(link), {
      ...link,
      x0: (nodes.get(link.from)?.x ?? 0) + opts.nodeWidth,
      x1: nodes.get(link.to)?.x ?? 0,
      y0: 0,
      y1: 0,
      h: Math.max(link.value * scale, 0.75),
    });
  }
  const bySource = [...flow.links].sort(
    (a, b) => yOf(a.from) - yOf(b.from) || yOf(a.to) - yOf(b.to),
  );
  for (const link of bySource) {
    const box = boxes.get(flowLinkKey(link))!;
    const offset = outOffset.get(link.from) ?? 0;
    box.y0 = yOf(link.from) + offset;
    outOffset.set(link.from, offset + link.value * scale);
  }
  const byTarget = [...flow.links].sort(
    (a, b) => yOf(a.to) - yOf(b.to) || yOf(a.from) - yOf(b.from),
  );
  for (const link of byTarget) {
    const box = boxes.get(flowLinkKey(link))!;
    const offset = inOffset.get(link.to) ?? 0;
    box.y1 = yOf(link.to) + offset;
    inOffset.set(link.to, offset + link.value * scale);
  }

  return {
    width,
    height: height + opts.bottom,
    columnGap,
    columnX,
    nodes,
    links: [...boxes.values()],
  };
}
