"use client";

import { useCallback, useId, useMemo, useState, type ReactNode } from "react";
import { ChevronRight, RefreshCw, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useElementWidth } from "@/hooks/use-element-width";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import {
  FLOW_MAX_STEPS,
  buildStepFlow,
  flowColumnSummaries,
  flowLinkKey,
  flowNode,
  flowNodeDetail,
  flowThrough,
  layoutStepFlow,
  topFlowJourneys,
  type FlowColumn,
  type FlowDirection,
  type FlowNode,
  type FlowNodeKind,
  type FlowPath,
  type FlowShare,
  type FlowShareList,
  type FlowStub,
  type StepFlow,
} from "@/lib/analytics/journey/flow";
import { getProspectJourneyFlow } from "./actions";

type Props = { from: string; to: string; viewSwitch?: ReactNode };

const ALL = "__all__";
const NODE_W = 10;
const TAIL_W = 22;
const TAIL_DROP = 8;
const NARROW_W = 640;
const LABEL_W = 176;
const HALO = "[text-shadow:0_0_2px_var(--card),0_0_3px_var(--card),0_0_5px_var(--card),0_0_8px_var(--card)]";

const PAGE_COLOR = "color-mix(in oklab, var(--foreground) 62%, var(--card))";
const SOFT_COLOR = "color-mix(in oklab, var(--foreground) 30%, var(--card))";
const SOURCE_COLOR = "var(--chart-4)";
const STUB_COLOR: Record<FlowStub, string> = {
  dropoff: "var(--destructive)",
  converted: "var(--chart-2)",
  open: SOFT_COLOR,
  more: SOFT_COLOR,
  start: SOURCE_COLOR,
};

const count = (n: number) => n.toLocaleString("en");
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function colorOf(kind: FlowNodeKind | "stub", key: string): string {
  if (kind === "source") return SOURCE_COLOR;
  if (kind === "page") return PAGE_COLOR;
  return STUB_COLOR[key as FlowStub] ?? PAGE_COLOR;
}

function stubLabel(stub: string, direction: FlowDirection): string {
  if (stub === "dropoff") return "Drop-off";
  if (stub === "converted") return "Converted";
  if (stub === "open") return "Still browsing";
  if (stub === "start") return "Started here";
  return direction === "entry" ? "Went on to later pages" : "Came from earlier pages";
}

function keyLabel(
  kind: FlowNodeKind | "stub",
  key: string,
  direction: FlowDirection,
  node?: FlowNode | null,
): string {
  if (node?.other) {
    const noun = node.kind === "source" ? "sources" : "pages";
    return `Other (${count(node.members.length)} ${noun})`;
  }
  if (kind === "stub" || kind === "outcome") return stubLabel(key, direction);
  if (kind === "page") return key === "/" ? "Home" : key;
  return key;
}

function ordinal(n: number): string {
  return n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}

function columnTitle(column: FlowColumn, direction: FlowDirection): string {
  if (column.kind === "source") return "Entry source";
  if (column.kind === "outcome") return "Outcome";
  if (direction === "entry") {
    return column.depth === 1 ? "Landing page" : `${ordinal(column.depth)} page`;
  }
  if (column.depth === 1) return "Last page";
  return column.depth === 2 ? "Page before" : `${column.depth - 1} pages before`;
}

function ribbon(x0: number, y0: number, x1: number, y1: number, h: number): string {
  const mx = (x0 + x1) / 2;
  return (
    `M${x0},${y0}C${mx},${y0} ${mx},${y1} ${x1},${y1}` +
    `L${x1},${y1 + h}C${mx},${y1 + h} ${mx},${y0 + h} ${x0},${y0 + h}Z`
  );
}

type Tip = { x: number; y: number; title: string; body: string };

function FlowChart({
  flow,
  selectedId,
  onSelect,
}: {
  flow: StepFlow;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const gradientId = useId();
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const narrow = width < NARROW_W;
  const { direction } = flow;

  const layout = useMemo(
    () =>
      layoutStepFlow(flow, {
        width,
        top: 52,
        bottom: 16,
        padLeft: direction === "exit" ? TAIL_W + 16 : 16,
        labelWidth: LABEL_W,
        nodeWidth: NODE_W,
        barArea: narrow ? 240 : 320,
        minBar: 2,
        minRow: 38,
        rowGap: 6,
        minColumnGap: LABEL_W + NODE_W + 14,
      }),
    [flow, width, narrow, direction],
  );
  const summaries = useMemo(() => flowColumnSummaries(flow), [flow]);
  const nodeById = useMemo(
    () => new Map(flow.columns.flatMap((c) => c.nodes.map((n) => [n.id, n] as const))),
    [flow],
  );

  const activeId = hoverId ?? selectedId;
  const highlight = useMemo(
    () => (activeId && nodeById.has(activeId) ? flowThrough(flow, activeId) : null),
    [flow, activeId, nodeById],
  );

  const showExitEnd = useCallback(
    (el: HTMLDivElement | null) => {
      if (el && direction === "exit") el.parentElement?.scrollTo({ left: el.scrollWidth });
    },
    [direction],
  );

  const lastColumn = flow.columns.length - 1;
  const labelWidthOf = (col: number) =>
    col === lastColumn ? LABEL_W - 8 : layout.columnGap - NODE_W - 14;
  const linkColor = (fromId: string, toId: string) => {
    const from = nodeById.get(fromId);
    const to = nodeById.get(toId);
    if (to?.kind === "outcome") return colorOf("outcome", to.key);
    if (from?.kind === "source") return SOURCE_COLOR;
    return "var(--foreground)";
  };
  const fadeId = (stub: FlowStub) => `${gradientId}-${stub}`;
  const tailSide = direction === "entry" ? 1 : -1;

  return (
    <div
      ref={ref}
      className="relative w-full overflow-x-auto overscroll-x-contain"
      onKeyDown={(e) => {
        if (e.key === "Escape") onSelect(null);
      }}
    >
      {width === 0 ? (
        <Skeleton className="h-[420px] w-full rounded-none" />
      ) : (
        <div
          ref={showExitEnd}
          className="relative"
          style={{ width: layout.width, height: layout.height }}
        >
          <svg
            width={layout.width}
            height={layout.height}
            role="img"
            aria-label={`Visit flow, ${direction === "entry" ? "from entry" : "to exit"}: ${count(flow.total)} Visits across ${flow.columns.length} columns. The same figures are listed as text below.`}
            className="absolute inset-0"
            onClick={() => onSelect(null)}
          >
            <defs>
              {(Object.keys(STUB_COLOR) as FlowStub[]).map((stub) => (
                <linearGradient key={stub} id={fadeId(stub)} x1="0" x2="1" y1="0" y2="0">
                  <stop
                    offset="0"
                    stopColor={STUB_COLOR[stub]}
                    stopOpacity={tailSide === 1 ? 0.6 : 0}
                  />
                  <stop
                    offset="1"
                    stopColor={STUB_COLOR[stub]}
                    stopOpacity={tailSide === 1 ? 0 : 0.6}
                  />
                </linearGradient>
              ))}
            </defs>

            <g>
              {layout.links.map((link) => {
                const fromNode = nodeById.get(link.from)!;
                const toNode = nodeById.get(link.to)!;
                const color = linkColor(link.from, link.to);
                const neutral = color === "var(--foreground)";
                const lit = highlight?.links.get(flowLinkKey(link)) ?? 0;
                const base = neutral ? 0.12 : 0.16;
                const showTip = (e: { clientX: number; clientY: number }) =>
                  setTip({
                    x: e.clientX,
                    y: e.clientY,
                    title: `${keyLabel(fromNode.kind, fromNode.key, direction, fromNode)} → ${keyLabel(toNode.kind, toNode.key, direction, toNode)}`,
                    body:
                      direction === "entry"
                        ? `${count(link.value)} Visits · ${pct(link.value, fromNode.value)}% of those on ${keyLabel(fromNode.kind, fromNode.key, direction, fromNode)}`
                        : `${count(link.value)} Visits · ${pct(link.value, toNode.value)}% of those reaching ${keyLabel(toNode.kind, toNode.key, direction, toNode)}`,
                  });
                return (
                  <g key={flowLinkKey(link)}>
                    <path
                      d={ribbon(link.x0, link.y0, link.x1, link.y1, link.h)}
                      fill={color}
                      fillOpacity={highlight ? base * 0.45 : base}
                      onPointerMove={showTip}
                      onPointerLeave={() => setTip(null)}
                    />
                    {lit > 0 ? (
                      <path
                        d={ribbon(
                          link.x0,
                          link.y0,
                          link.x1,
                          link.y1,
                          Math.max(0.75, (link.h * lit) / link.value),
                        )}
                        fill={color}
                        fillOpacity={neutral ? 0.4 : 0.6}
                        pointerEvents="none"
                      />
                    ) : null}
                  </g>
                );
              })}
            </g>

            <g>
              {flow.columns.flatMap((column) =>
                column.nodes.map((node) => {
                  const box = layout.nodes.get(node.id)!;
                  const dim = highlight !== null && !highlight.nodes.has(node.id);
                  const selected = node.id === selectedId;
                  return (
                    <g
                      key={node.id}
                      opacity={dim ? 0.3 : 1}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect(selected ? null : node.id);
                      }}
                      onPointerEnter={(e) => {
                        if (e.pointerType === "mouse") setHoverId(node.id);
                      }}
                      onPointerLeave={() => setHoverId(null)}
                    >
                      {box.segments.map((segment) => {
                        if (segment.kind === "flow") return null;
                        const x0 = tailSide === 1 ? box.x + NODE_W : box.x - TAIL_W;
                        const x1 = x0 + TAIL_W;
                        const yNear = segment.y;
                        const yFar = segment.y + TAIL_DROP;
                        return (
                          <path
                            key={`tail-${segment.kind}`}
                            d={ribbon(
                              x0,
                              tailSide === 1 ? yNear : yFar - 2 * TAIL_DROP,
                              x1,
                              tailSide === 1 ? yFar : yNear,
                              Math.max(1.5, segment.h),
                            )}
                            fill={`url(#${fadeId(segment.kind)})`}
                          />
                        );
                      })}
                      {box.segments.map((segment, i) => (
                        <rect
                          key={segment.kind}
                          x={box.x}
                          y={segment.y + (i > 0 && segment.h > 3 ? 1 : 0)}
                          width={NODE_W}
                          height={Math.max(1, segment.h - (i > 0 && segment.h > 3 ? 1 : 0))}
                          rx={1.5}
                          fill={
                            segment.kind === "flow"
                              ? colorOf(node.kind, node.key)
                              : STUB_COLOR[segment.kind]
                          }
                        />
                      ))}
                      <rect
                        x={box.x - 4}
                        y={box.y - 2}
                        width={NODE_W + 8}
                        height={Math.max(box.h, 12) + 4}
                        rx={3}
                        fill="transparent"
                        stroke={selected ? "var(--foreground)" : "none"}
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                }),
              )}
            </g>
          </svg>

          {flow.columns.map((column) => {
            const summary = summaries[column.index]!;
            return (
              <div
                key={`head-${column.index}`}
                className="pointer-events-none absolute top-0 space-y-0.5 pt-2"
                style={{ left: layout.columnX[column.index], width: labelWidthOf(column.index) + NODE_W }}
              >
                <p className="truncate text-xs font-semibold text-foreground">
                  {columnTitle(column, direction)}
                </p>
                <p className="truncate text-[11px] tabular-nums text-muted-foreground">
                  {count(column.total)} Visits
                  {direction === "entry" && column.kind === "page"
                    ? ` · ${summary.leftPct}% drop off`
                    : ""}
                </p>
              </div>
            );
          })}

          {flow.columns.flatMap((column) =>
            column.nodes.map((node) => {
              const box = layout.nodes.get(node.id)!;
              const label = keyLabel(node.kind, node.key, direction, node);
              const dim = highlight !== null && !highlight.nodes.has(node.id);
              const dropped = node.stubs.dropoff ?? 0;
              const started = node.stubs.start ?? 0;
              const note =
                direction === "entry" && dropped > 0
                  ? { color: STUB_COLOR.dropoff, text: `${pct(dropped, node.value)}% drop off` }
                  : direction === "exit" && started > 0
                    ? { color: STUB_COLOR.start, text: `${pct(started, node.value)}% started here` }
                    : null;
              return (
                <button
                  key={`label-${node.id}`}
                  type="button"
                  aria-pressed={node.id === selectedId}
                  aria-label={`${label}, ${columnTitle(column, direction)}: ${count(node.value)} Visits, ${pct(node.value, flow.total)}% of all${note ? `, ${note.text}` : ""}`}
                  title={label}
                  onClick={() => onSelect(node.id === selectedId ? null : node.id)}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") setHoverId(node.id);
                  }}
                  onPointerLeave={() => setHoverId(null)}
                  onFocus={() => setHoverId(node.id)}
                  onBlur={() => setHoverId(null)}
                  className={`absolute flex cursor-pointer flex-col items-start rounded-sm px-1.5 text-left outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring ${dim ? "opacity-35" : ""}`}
                  style={{
                    left: box.x + NODE_W + 2,
                    top: box.y - 1,
                    width: labelWidthOf(column.index),
                    minHeight: 36,
                  }}
                >
                  <span className={`block w-full truncate text-xs font-medium leading-4 text-foreground ${HALO}`}>
                    {label}
                  </span>
                  <span className={`flex w-full items-center gap-1 truncate text-[11px] leading-4 tabular-nums text-muted-foreground ${HALO}`}>
                    {count(node.value)} · {pct(node.value, flow.total)}%
                    {note ? (
                      <>
                        <span
                          aria-hidden
                          className="ml-1 inline-block h-1.5 w-1.5 shrink-0 rounded-[1px]"
                          style={{ backgroundColor: note.color }}
                        />
                        <span className="truncate">{note.text}</span>
                      </>
                    ) : null}
                  </span>
                </button>
              );
            }),
          )}
        </div>
      )}

      {tip ? (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 max-w-64 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg"
          style={{ left: tip.x + 12, top: tip.y + 12 }}
        >
          <p className="font-medium">{tip.title}</p>
          <p className="tabular-nums text-muted-foreground">{tip.body}</p>
        </div>
      ) : null}
    </div>
  );
}

function ShareRows({
  title,
  list,
  direction,
  flow,
  empty,
  onSelect,
}: {
  title: string;
  list: FlowShareList;
  direction: FlowDirection;
  flow: StepFlow;
  empty: string;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="min-w-0 space-y-2">
      <h4 className="text-xs font-semibold text-foreground">{title}</h4>
      {list.rows.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {list.rows.map((row: FlowShare) => {
            const node = row.nodeId ? flowNode(flow, row.nodeId) : null;
            const label = keyLabel(row.kind, row.key, direction, node);
            const body = (
              <>
                <span className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden
                      className="inline-block h-2 w-2 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: colorOf(row.kind, row.key) }}
                    />
                    <span className="truncate text-xs font-medium text-foreground" title={label}>
                      {label}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {count(row.count)}
                    <span className="mx-1 text-border">·</span>
                    <span className="font-medium text-foreground">{row.pct}%</span>
                  </span>
                </span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.min(100, row.pct)}%`,
                      backgroundColor: colorOf(row.kind, row.key),
                    }}
                  />
                </span>
              </>
            );
            return (
              <li key={`${row.kind}-${row.key}`}>
                {row.nodeId ? (
                  <button
                    type="button"
                    onClick={() => onSelect(row.nodeId!)}
                    className="block w-full cursor-pointer rounded-sm text-left outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {body}
                  </button>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.more > 0 ? (
        <p className="text-[11px] tabular-nums text-muted-foreground">
          + {count(list.more)} more · {count(list.moreCount)} Visits
        </p>
      ) : null}
    </section>
  );
}

function Journeys({
  flow,
  nodeId,
  title,
  onSelect,
}: {
  flow: StepFlow;
  nodeId: string | null;
  title: string;
  onSelect: (id: string) => void;
}) {
  const journeys = topFlowJourneys(flow, nodeId);
  const { direction } = flow;
  return (
    <section className="min-w-0 space-y-2">
      <h4 className="text-xs font-semibold text-foreground">{title}</h4>
      <ol className="space-y-2">
        {journeys.map((journey) => {
          const stub = (
            <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              <span
                aria-hidden
                className="inline-block h-1.5 w-1.5 rounded-[1px]"
                style={{ backgroundColor: STUB_COLOR[journey.stub] }}
              />
              {stubLabel(journey.stub, direction)}
            </span>
          );
          return (
            <li
              key={`${journey.steps.map((s) => s.nodeId).join(">")}#${journey.stub}`}
              className="flex items-start justify-between gap-3"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1">
                {direction === "exit" ? stub : null}
                {journey.steps.map((step, i) => (
                  <span key={step.nodeId} className="inline-flex min-w-0 items-center gap-1">
                    {i > 0 || direction === "exit" ? (
                      <ChevronRight aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground" />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onSelect(step.nodeId)}
                      className="max-w-40 cursor-pointer truncate rounded-sm border px-1.5 py-0.5 text-[11px] font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {keyLabel(step.kind, step.key, direction, flowNode(flow, step.nodeId))}
                    </button>
                  </span>
                ))}
                {direction === "entry" ? (
                  <span className="inline-flex items-center gap-1">
                    <ChevronRight aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground" />
                    {stub}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 pt-0.5 text-[11px] tabular-nums text-muted-foreground">
                {count(journey.count)}
                <span className="mx-1 text-border">·</span>
                <span className="font-medium text-foreground">{journey.pct}%</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function FlowDetail({
  flow,
  selectedId,
  onSelect,
  onOnlySource,
}: {
  flow: StepFlow;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOnlySource: (source: string) => void;
}) {
  const { direction } = flow;
  const detail = selectedId ? flowNodeDetail(flow, selectedId) : null;

  if (!detail) {
    const summaries = flowColumnSummaries(flow);
    const ends: FlowShareList = {
      rows: flow.columns
        .filter((c) => c.kind === "page")
        .map((c) => ({
          nodeId: null,
          key: columnTitle(c, direction),
          kind: "stub" as const,
          count:
            direction === "entry"
              ? summaries[c.index]!.left
              : c.nodes.reduce((sum, n) => sum + (n.stubs.start ?? 0), 0),
          pct: 0,
        }))
        .map((row) => ({ ...row, pct: pct(row.count, flow.total) })),
      more: 0,
      moreCount: 0,
    };
    return (
      <div className="grid grid-cols-1 gap-6 border-t px-4 py-4 lg:grid-cols-3">
        <section className="min-w-0 space-y-2">
          <h4 className="text-xs font-semibold text-foreground">
            {direction === "entry" ? "Where Visits drop off" : "Where Visits started"}
          </h4>
          <ul className="space-y-2">
            {ends.rows.map((row) => (
              <li key={row.key}>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-foreground">{row.key}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {count(row.count)}
                    <span className="mx-1 text-border">·</span>
                    <span className="font-medium text-foreground">{row.pct}%</span>
                  </span>
                </span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.min(100, row.pct)}%`,
                      backgroundColor:
                        direction === "entry" ? STUB_COLOR.dropoff : STUB_COLOR.start,
                    }}
                  />
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted-foreground">Share of all Visits in view.</p>
        </section>
        <div className="min-w-0 lg:col-span-2">
          <Journeys flow={flow} nodeId={null} title="Top journeys" onSelect={onSelect} />
        </div>
      </div>
    );
  }

  const { node } = detail;
  const column = flow.columns[node.col]!;
  const label = keyLabel(node.kind, node.key, direction, node);
  return (
    <div className="space-y-4 border-t px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{label}</p>
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {columnTitle(column, direction)} · {count(node.value)} Visits · {detail.sharePct}% of
            all
          </p>
        </div>
        <div className="flex items-center gap-2">
          {node.kind === "source" && !node.other ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => onOnlySource(node.key)}
            >
              Only this source
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={() => onSelect(null)}
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {node.other ? (
          <ShareRows
            title={node.kind === "source" ? "Sources in Other" : "Pages in Other"}
            list={detail.members}
            direction={direction}
            flow={flow}
            empty="Nothing grouped here."
            onSelect={onSelect}
          />
        ) : null}
        {column.index > 0 || direction === "exit" ? (
          <ShareRows
            title="Came from"
            list={detail.inbound}
            direction={direction}
            flow={flow}
            empty="Nothing before this."
            onSelect={onSelect}
          />
        ) : null}
        {column.index < flow.columns.length - 1 || direction === "entry" ? (
          <ShareRows
            title="Went next"
            list={detail.outbound}
            direction={direction}
            flow={flow}
            empty="Nothing after this."
            onSelect={onSelect}
          />
        ) : null}
        {node.other && column.index > 0 ? null : (
          <Journeys
            flow={flow}
            nodeId={node.id}
            title="Top journeys through here"
            onSelect={onSelect}
          />
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[11px] text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums leading-6 text-foreground">{value}</p>
      {hint ? <p className="truncate text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function FlowStats({ paths, includeConverted }: { paths: FlowPath[]; includeConverted: boolean }) {
  let visits = 0;
  let onePage = 0;
  let dropOffs = 0;
  let converted = 0;
  for (const p of paths) {
    visits += p.count;
    if (p.pages.length === 1 && !p.cut) onePage += p.count;
    if (p.outcome === "dropoff") dropOffs += p.count;
    if (p.outcome === "converted") converted += p.count;
  }
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-t px-4 py-3 sm:grid-cols-4">
      <Stat label="Visits" value={count(visits)} />
      <Stat
        label="Saw one page only"
        value={`${pct(onePage, visits)}%`}
        hint={`${count(onePage)} Visits`}
      />
      <Stat
        label="Ended in Drop-off"
        value={`${pct(dropOffs, visits)}%`}
        hint={`${count(dropOffs)} Visits`}
      />
      {includeConverted ? (
        <Stat
          label="Converted"
          value={`${pct(converted, visits)}%`}
          hint={`${count(converted)} Visits`}
        />
      ) : (
        <Stat
          label="Went past the landing page"
          value={`${pct(visits - onePage, visits)}%`}
          hint={`${count(visits - onePage)} Visits`}
        />
      )}
    </div>
  );
}

function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex h-8 items-center gap-1 rounded-md border bg-muted/40 pl-2 pr-1 text-[11px] text-muted-foreground">
      {label}
      <button
        type="button"
        onClick={onClear}
        aria-label={`Clear ${label}`}
        className="cursor-pointer rounded-sm p-0.5 hover:bg-muted hover:text-foreground"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function Legend({ direction, includeConverted }: { direction: FlowDirection; includeConverted: boolean }) {
  const items: { color: string; label: string }[] = [
    { color: SOURCE_COLOR, label: direction === "entry" ? "Entry source" : "Started here" },
    { color: PAGE_COLOR, label: "Page" },
    { color: STUB_COLOR.dropoff, label: "Drop-off" },
    ...(includeConverted ? [{ color: STUB_COLOR.converted, label: "Converted" }] : []),
    {
      color: SOFT_COLOR,
      label: direction === "entry" ? "Still browsing, or later pages" : "Still browsing, or earlier pages",
    },
  ];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 px-4 pb-2 text-[11px] text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-2 w-2 rounded-[2px]"
            style={{ backgroundColor: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export function ProspectFlowCard({ from, to, viewSwitch }: Props) {
  const [direction, setDirection] = useState<FlowDirection>("entry");
  const [steps, setSteps] = useState(4);
  const [topN, setTopN] = useState(5);
  const [entrySource, setEntrySource] = useState(ALL);
  const [visitorCohort, setVisitorCohort] = useState(ALL);
  const [countries, setCountries] = useState<string[]>([]);
  const [includeConverted, setIncludeConverted] = useState(false);
  const [groupPaths, setGroupPaths] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filters = {
    entrySource: entrySource === ALL ? null : entrySource,
    visitorCohort:
      visitorCohort === "new" || visitorCohort === "returning"
        ? (visitorCohort as "new" | "returning")
        : null,
    countries: countries.length > 0 ? countries : null,
    includeConverted,
    groupPaths,
  };
  const { data, last, error, loading, reload } = useKeyedLoad(
    JSON.stringify([from, to, filters]),
    () => getProspectJourneyFlow({ from, to, ...filters }),
  );
  const shown = data ?? last;
  const loaded = shown?.ok ? shown : null;
  const failure = error ?? (data && !data.ok ? data.error : null);

  const paths = loaded ? (direction === "entry" ? loaded.fromEntry : loaded.toExit) : null;
  const flow = useMemo(
    () => (paths ? buildStepFlow(paths, { direction, steps, topN }) : null),
    [paths, direction, steps, topN],
  );
  const selected = flow && selectedId && flowNode(flow, selectedId) ? selectedId : null;

  const reshape = (change: () => void) => {
    setSelectedId(null);
    change();
  };
  const activeFilters =
    (entrySource === ALL ? 0 : 1) +
    (visitorCohort === ALL ? 0 : 1) +
    (countries.length > 0 ? 1 : 0) +
    (includeConverted ? 1 : 0) +
    (groupPaths ? 0 : 1);
  const resetFilters = () =>
    reshape(() => {
      setEntrySource(ALL);
      setVisitorCohort(ALL);
      setCountries([]);
      setIncludeConverted(false);
      setGroupPaths(true);
      setTopN(5);
    });

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 px-4 py-3">
        <CardTitle className="text-base font-medium">Prospect journey</CardTitle>
        <div className="flex items-center gap-1">
          {viewSwitch}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={reload}
            disabled={loading}
            aria-label="Refresh journey"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-2">
          <div
            role="group"
            aria-label="Read the flow from"
            className="inline-flex rounded-md border p-0.5"
          >
            {(
              [
                ["entry", "From entry"],
                ["exit", "To exit"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={direction === value}
                onClick={() => reshape(() => setDirection(value))}
                className={`h-8 cursor-pointer rounded-[5px] px-3 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring ${direction === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <Select value={String(steps)} onValueChange={(v) => reshape(() => setSteps(Number(v)))}>
            <SelectTrigger className="h-9 min-h-9 w-auto gap-1 text-xs" aria-label="Steps shown">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: FLOW_MAX_STEPS - 1 }, (_, i) => i + 2).map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n} pages deep
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filters
                {activeFilters > 0 ? (
                  <span className="rounded-full bg-primary px-1.5 text-[10px] tabular-nums text-primary-foreground">
                    {activeFilters}
                  </span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="max-h-[70vh] w-72 space-y-4 overflow-y-auto">
              <div className="space-y-1.5">
                <Label htmlFor="flow-source" className="text-xs">
                  Entry source
                </Label>
                <Select value={entrySource} onValueChange={(v) => reshape(() => setEntrySource(v))}>
                  <SelectTrigger id="flow-source" className="h-9 min-h-9 w-full text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All entry sources</SelectItem>
                    {(loaded?.entrySources ?? []).map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="flow-cohort" className="text-xs">
                  Visitors
                </Label>
                <Select value={visitorCohort} onValueChange={(v) => reshape(() => setVisitorCohort(v))}>
                  <SelectTrigger id="flow-cohort" className="h-9 min-h-9 w-full text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All visitors</SelectItem>
                    <SelectItem value="new">New</SelectItem>
                    <SelectItem value="returning">Returning</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium">Countries</p>
                {(loaded?.countries ?? []).length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No countries yet.</p>
                ) : (
                  <ul className="max-h-36 space-y-0.5 overflow-y-auto rounded-md border p-1">
                    {(loaded?.countries ?? []).map((code) => (
                      <li key={code}>
                        <label className="flex cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 text-xs hover:bg-muted">
                          <Checkbox
                            checked={countries.includes(code)}
                            onCheckedChange={() =>
                              reshape(() =>
                                setCountries((prev) =>
                                  prev.includes(code)
                                    ? prev.filter((c) => c !== code)
                                    : [...prev, code],
                                ),
                              )
                            }
                          />
                          {code}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="flow-top" className="text-xs">
                  Rows per column
                </Label>
                <Select value={String(topN)} onValueChange={(v) => reshape(() => setTopN(Number(v)))}>
                  <SelectTrigger id="flow-top" className="h-9 min-h-9 w-full text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="3">Top 3 · rest as Other</SelectItem>
                    <SelectItem value="5">Top 5 · rest as Other</SelectItem>
                    <SelectItem value="8">Top 8 · rest as Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="flow-converted" className="text-xs font-normal">
                  Include converted
                </Label>
                <Switch
                  id="flow-converted"
                  checked={includeConverted}
                  onCheckedChange={(v) => reshape(() => setIncludeConverted(v))}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="flow-group" className="text-xs font-normal">
                  Group blog posts
                </Label>
                <Switch
                  id="flow-group"
                  checked={groupPaths}
                  onCheckedChange={(v) => reshape(() => setGroupPaths(v))}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 w-full gap-1.5 text-xs"
                onClick={resetFilters}
                disabled={activeFilters === 0 && topN === 5}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset filters
              </Button>
            </PopoverContent>
          </Popover>
          {entrySource === ALL ? null : (
            <Chip label={`Source: ${entrySource}`} onClear={() => reshape(() => setEntrySource(ALL))} />
          )}
          {visitorCohort === ALL ? null : (
            <Chip
              label={visitorCohort === "new" ? "New visitors" : "Returning visitors"}
              onClear={() => reshape(() => setVisitorCohort(ALL))}
            />
          )}
          {countries.length > 0 ? (
            <Chip
              label={countries.length === 1 ? `Country: ${countries[0]}` : `${countries.length} countries`}
              onClear={() => reshape(() => setCountries([]))}
            />
          ) : null}
          {includeConverted ? (
            <Chip label="Incl. converted" onClear={() => reshape(() => setIncludeConverted(false))} />
          ) : null}
          {groupPaths ? null : (
            <Chip label="Blog posts split" onClear={() => reshape(() => setGroupPaths(true))} />
          )}
        </div>

        {failure ? (
          <p className="border-t px-4 py-3 text-sm text-destructive">{failure}</p>
        ) : !loaded || !flow || !paths ? (
          <Skeleton className="h-[min(70vh,560px)] w-full rounded-none" />
        ) : flow.total === 0 ? (
          <p className="border-t px-4 py-3 text-sm text-muted-foreground">
            No page views in this range yet. Browse the storefront to generate Visits.
          </p>
        ) : (
          <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <FlowStats paths={loaded.fromEntry} includeConverted={includeConverted} />
            <div className="border-t pt-1">
              <p className="px-4 pb-1 pt-2 text-[11px] text-muted-foreground">
                {direction === "entry"
                  ? "Each column is the next page of a Visit. Bar height is Visits; the red end of a bar is the share that dropped off there. Pick a bar to follow its Visits."
                  : "Each column is one page closer to the end of a Visit. The coloured end of a bar is the share that started there. Pick a bar to follow its Visits."}
              </p>
              <Legend direction={direction} includeConverted={includeConverted} />
              <FlowChart
                key={`${direction}-${steps}`}
                flow={flow}
                selectedId={selected}
                onSelect={setSelectedId}
              />
            </div>
            <FlowDetail
              flow={flow}
              selectedId={selected}
              onSelect={setSelectedId}
              onOnlySource={(source) => reshape(() => setEntrySource(source))}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
