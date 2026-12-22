"use client";

import { useCallback, useMemo, type CSSProperties } from "react";
import { Group } from "@visx/group";
import { scaleTime, scaleLinear } from "@visx/scale";
import { LinePath } from "@visx/shape";
import { curveLinear, curveMonotoneX } from "@visx/curve";
import { AxisBottom, AxisLeft } from "@visx/axis";
import { GridRows, GridColumns } from "@visx/grid";
import { useTooltip, TooltipWithBounds, defaultStyles } from "@visx/tooltip";
import { localPoint } from "@visx/event";
import { ChartWidth } from "./ChartWidth";
import { addDays, startOfMonth } from "date-fns";
import { formatYmd, parseYmd } from "@/components/ui/date-picker";
import { sgBucketLabel, sgBuckets, type SgBucket } from "@/lib/analytics/sg-calendar";

type TimelineDataPoint = {
  date: Date;
  units: number;
  revenue: number;
};

type ProductTimeline = {
  id: string;
  name: string;
  category: string;
  data: TimelineDataPoint[];
  color?: string;
};

type ProductTimelineVisxProps = {
  products: ProductTimeline[];
  viewMode: "parts" | "products";
  dateRange: { from: Date; to: Date };
  metric: "units" | "revenue";
  currency?: string | null;
};

const palette = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"] as const;

const NAMED_SERIES = palette.length - 1;

type Bucket = SgBucket & { date: Date; x: Date };

function bucketsOf(range: { from: Date; to: Date }): Bucket[] {
  return sgBuckets(formatYmd(range.from), formatYmd(range.to)).map((b) => {
    const date = parseYmd(b.from);
    return { ...b, date, x: b.unit === "month" ? startOfMonth(date) : date };
  });
}

const pointIn = (product: ProductTimeline, bucket: Bucket) =>
  product.data.find((pt) => pt.date.getTime() === bucket.date.getTime());

const NO_SALES = { units: 0, revenue: 0 };

const tooltipStyles: CSSProperties = {
  ...(defaultStyles as CSSProperties),
  backgroundColor: "var(--popover)",
  color: "var(--popover-foreground)",
  border: "1px solid var(--border)",
  boxShadow: "0 10px 25px rgba(0,0,0,0.15)",
  padding: "12px 12px",
  borderRadius: "10px",
  fontSize: "12px",
  position: "fixed",
  zIndex: 1000,
};

function Chart({
  width,
  height,
  products,
  dateRange,
  viewMode,
  metric,
  currency,
}: {
  width: number;
  height: number;
  products: ProductTimeline[];
  dateRange: { from: Date; to: Date };
  viewMode: "parts" | "products";
  metric: "units" | "revenue";
  currency?: string | null;
}) {
  const margin =
    width < 420
      ? { top: 12, right: 12, bottom: 36, left: 44 }
      : { top: 16, right: 16, bottom: 44, left: 56 };
  const axisFontSize = width < 420 ? 10 : 11;

  const innerWidth = Math.max(10, width - margin.left - margin.right);
  const innerHeight = Math.max(10, height - margin.top - margin.bottom);

  const valueForMetric = useCallback(
    (d: { units: number; revenue: number }) => (metric === "revenue" ? d.revenue : d.units),
    [metric]
  );

  const buckets = useMemo(() => bucketsOf(dateRange), [dateRange]);
  const daily = buckets[0]?.unit === "day";

  const bucketTotals = useMemo(
    () => buckets.map((b) => products.reduce((sum, p) => sum + valueForMetric(pointIn(p, b) ?? NO_SALES), 0)),
    [buckets, products, valueForMetric]
  );

  const compactNumber = useMemo(
    () =>
      new Intl.NumberFormat("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    []
  );

  const {
    tooltipData,
    tooltipLeft,
    tooltipTop,
    tooltipOpen,
    showTooltip,
    hideTooltip,
  } = useTooltip<{
    bucket: Bucket;
    total: number;
    breakdown: Array<{
      id: string;
      name: string;
      color: string;
      value: number;
      units: number;
      revenue: number;
    }>;
  }>();

  const xScale = useMemo(() => {
    const first = buckets[0]?.x ?? dateRange.from;
    const last = buckets[buckets.length - 1]?.x ?? first;
    const domain: [Date, Date] =
      first.getTime() === last.getTime() ? [addDays(first, -1), addDays(first, 1)] : [first, last];
    return scaleTime<number>({ domain, range: [0, innerWidth] });
  }, [buckets, dateRange.from, innerWidth]);

  const ticks = useMemo(() => {
    const step = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(innerWidth / 70))));
    return buckets.filter((_, idx) => idx % step === 0);
  }, [buckets, innerWidth]);
  const lastBucket = buckets[buckets.length - 1];
  const spansYears = buckets.length > 0 && buckets[0].x.getFullYear() !== lastBucket.x.getFullYear();
  const labelAt = (date: Date) => {
    const bucket = buckets.find((b) => b.x.getTime() === date.getTime());
    return bucket ? sgBucketLabel(bucket, spansYears ? "short" : "none") : "";
  };
  const anchorAt = (date: Date) =>
    buckets.length > 1 && date.getTime() === lastBucket.x.getTime() ? ("end" as const) : ("middle" as const);

  const yScale = useMemo(() => {
    const allValues = products.flatMap((p) => p.data.map((d) => valueForMetric(d)));
    const maxValue = Math.max(...allValues, 0);
    return scaleLinear<number>({
      domain: [0, maxValue * 1.1],
      range: [innerHeight, 0],
      nice: true,
    });
  }, [products, innerHeight, valueForMetric]);

  const handleMouseMove = (event: React.MouseEvent<SVGRectElement>) => {
    const point = localPoint(event);
    if (!point) return;

    const x = point.x - margin.left;
    const date = xScale.invert(x);

    if (buckets.length === 0) {
      hideTooltip();
      return;
    }
    const distance = (b: Bucket) => Math.abs(date.getTime() - b.x.getTime());
    const index = buckets.reduce((best, b, idx) => (distance(b) < distance(buckets[best]) ? idx : best), 0);
    const nearest = buckets[index];

    const breakdown = products
      .map((product, idx) => {
        const color = product.color ?? palette[Math.min(idx, palette.length - 1)];
        const match = pointIn(product, nearest);
        return {
          id: product.id,
          name: product.name,
          color,
          value: match ? valueForMetric(match) : 0,
          units: match ? match.units : 0,
          revenue: match ? match.revenue : 0,
        };
      })
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value);

    showTooltip({
      tooltipData: {
        bucket: nearest,
        total: bucketTotals[index] ?? 0,
        breakdown,
      },
      tooltipLeft: event.clientX + 12,
      tooltipTop: event.clientY + 12,
    });
  };

  const currencyFormatter = useMemo(() => {
    const cur = (currency ?? "SGD").toUpperCase();
    return new Intl.NumberFormat("en-SG", {
      style: "currency",
      currency: cur,
      maximumFractionDigits: 0,
    });
  }, [currency]);

  const yTickFormatter = useMemo(() => {
    if (metric === "revenue") {
      return (value: unknown) => currencyFormatter.format(Number(value));
    }
    const fmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 });
    return (value: unknown) => fmt.format(Number(value));
  }, [currencyFormatter, metric]);

  return (
    <div className="w-full">
      <svg width={width} height={height} style={{ width: "100%", height: "100%" }} className="block">
        <Group left={margin.left} top={margin.top}>
          <GridRows
            scale={yScale}
            width={innerWidth}
            strokeDasharray="3 3"
            stroke="var(--border)"
            strokeOpacity={0.45}
          />
          <GridColumns
            scale={xScale}
            height={innerHeight}
            strokeDasharray="3 3"
            stroke="var(--border)"
            strokeOpacity={0.45}
          />

          {products.map((product, idx) => {
            const color = product.color ?? palette[Math.min(idx, palette.length - 1)];
            return (
              <g key={product.id}>
                <LinePath
                  data={buckets}
                  x={(b) => xScale(b.x)}
                  y={(b) => yScale(valueForMetric(pointIn(product, b) ?? NO_SALES))}
                  stroke={color}
                  strokeWidth={2}
                  strokeOpacity={0.95}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  curve={daily ? curveLinear : curveMonotoneX}
                />
                {buckets.length === 1 && (
                  <circle
                    cx={xScale(buckets[0].x)}
                    cy={yScale(valueForMetric(pointIn(product, buckets[0]) ?? NO_SALES))}
                    r={4}
                    fill={color}
                  />
                )}
              </g>
            );
          })}

          <AxisBottom
            top={innerHeight}
            scale={xScale}
            stroke="var(--border)"
            tickStroke="var(--border)"
            tickValues={ticks.map((b) => b.x)}
            tickLabelProps={(date) => ({
              fill: "var(--muted-foreground)",
              fontSize: axisFontSize,
              textAnchor: anchorAt(date as Date),
              dy: "0.6em",
            })}
            tickFormat={(date) => labelAt(date as Date)}
          />

          <AxisLeft
            scale={yScale}
            stroke="var(--border)"
            tickStroke="var(--border)"
            numTicks={Math.max(2, Math.floor(innerHeight / 44))}
            tickLabelProps={() => ({
              fill: "var(--muted-foreground)",
              fontSize: axisFontSize,
              textAnchor: "end",
              dx: "-0.4em",
              dy: "0.33em",
            })}
            tickFormat={yTickFormatter}
          />

          <rect
            width={innerWidth}
            height={innerHeight}
            fill="transparent"
            onMouseMove={handleMouseMove}
            onMouseLeave={hideTooltip}
          />
        </Group>

        {(() => {
          const desired = Math.max(2, Math.floor(innerWidth / (daily ? 60 : 110)));
          const step = Math.max(1, Math.ceil(buckets.length / desired));
          const y = Math.max(10, margin.top - 8);

          if (daily && step > 1) return null;
          return buckets.map((bucket, idx) => {
            if (idx % step !== 0 && idx !== buckets.length - 1) return null;
            const x = xScale(bucket.x) + margin.left;
            const total = bucketTotals[idx] ?? 0;
            return (
              <text
                key={bucket.from}
                x={x}
                y={y}
                fill="var(--muted-foreground)"
                fontSize={axisFontSize}
                textAnchor={anchorAt(bucket.x)}
                style={{ pointerEvents: "none" }}
              >
                {metric === "revenue" ? currencyFormatter.format(total) : compactNumber.format(total)}
              </text>
            );
          });
        })()}
      </svg>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:gap-x-4 sm:text-xs">
        {products.map((product, idx) => {
          const color = product.color ?? palette[Math.min(idx, palette.length - 1)];
          return (
            <div key={product.id} className="flex items-center gap-2">
              <div className="size-2 rounded-sm" style={{ backgroundColor: color }} />
              <span className="text-muted-foreground">{product.name}</span>
            </div>
          );
        })}
      </div>

      {tooltipOpen && tooltipData && (
        <TooltipWithBounds
          key={`${tooltipData.bucket.from}-${viewMode}-${metric}`}
          top={tooltipTop}
          left={tooltipLeft}
          style={tooltipStyles}
        >
          <div className="space-y-2">
            <div className="font-semibold">{sgBucketLabel(tooltipData.bucket, "full")}</div>
            <div className="space-y-1">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Total:</span>
                <span className="font-medium">
                  {metric === "revenue"
                    ? currencyFormatter.format(tooltipData.total)
                    : compactNumber.format(tooltipData.total)}
                </span>
              </div>
            </div>

            {tooltipData.breakdown.length > 0 ? (
              <div className="space-y-1">
                <div className="text-[11px] text-muted-foreground">
                  {viewMode === "products" ? "Products" : "Parts"} (top {Math.min(8, tooltipData.breakdown.length)})
                </div>
                {tooltipData.breakdown.slice(0, 8).map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-3 text-[12px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="inline-block size-2 rounded-[3px]" style={{ backgroundColor: row.color }} />
                      <span className="truncate text-muted-foreground">{row.name}</span>
                    </div>
                    <div className="shrink-0 font-medium tabular-nums">
                      {metric === "revenue" ? currencyFormatter.format(row.value) : compactNumber.format(row.value)}
                    </div>
                  </div>
                ))}
                {tooltipData.breakdown.length > 8 ? (
                  <div className="text-[11px] text-muted-foreground">+{tooltipData.breakdown.length - 8} more</div>
                ) : null}
              </div>
            ) : (
              <div className="text-[11px] text-muted-foreground">Nothing sold.</div>
            )}
          </div>
        </TooltipWithBounds>
      )}
    </div>
  );
}

export function ProductTimelineVisx({
  products,
  viewMode,
  dateRange,
  metric,
  currency,
}: ProductTimelineVisxProps) {
  const filteredProducts = useMemo(() => {
    const inRange = products
      .map((product) => ({
        ...product,
        data: product.data.filter((d) => d.date >= dateRange.from && d.date <= dateRange.to),
      }))
      .filter((product) => product.data.length > 0);
    const total = (p: ProductTimeline) => p.data.reduce((sum, d) => sum + d.revenue, 0);
    const ranked = [...inRange].sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name));
    if (ranked.length <= palette.length) {
      return ranked.map((p, idx) => ({ ...p, color: palette[idx] }));
    }
    const named = ranked.slice(0, NAMED_SERIES).map((p, idx) => ({ ...p, color: palette[idx] }));
    const rest = ranked.slice(NAMED_SERIES);
    const folded: ProductTimeline = {
      id: "__rest__",
      name: `All others (${rest.length})`,
      category: "rest",
      color: "var(--muted-foreground)",
      data: rest[0].data.map((pt, i) => ({
        date: pt.date,
        units: rest.reduce((sum, p) => sum + (p.data[i]?.units ?? 0), 0),
        revenue: rest.reduce((sum, p) => sum + (p.data[i]?.revenue ?? 0), 0),
      })),
    };
    return [...named, folded];
  }, [products, dateRange]);

  const buckets = useMemo(() => bucketsOf(dateRange), [dateRange]);
  const minWidth = Math.max(520, buckets.length * (buckets[0]?.unit === "day" ? 12 : 90));

  if (filteredProducts.length === 0) {
    return (
      <div className="flex h-[320px] items-center justify-center">
        <p className="text-sm text-muted-foreground">
          No sales in this period.
        </p>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <div className="min-w-[520px]" style={{ minWidth }}>
        <ChartWidth>
          {({ width }) =>
            width < 10 ? null : (
              <Chart
                width={width}
                height={320}
                products={filteredProducts}
                dateRange={dateRange}
                viewMode={viewMode}
                metric={metric}
                currency={currency}
              />
            )
          }
        </ChartWidth>
      </div>
    </div>
  );
}
