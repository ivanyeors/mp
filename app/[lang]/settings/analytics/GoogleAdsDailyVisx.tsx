"use client";

import { useMemo, type CSSProperties, type PointerEvent } from "react";
import { format } from "date-fns";
import { AxisBottom, AxisLeft } from "@visx/axis";
import { localPoint } from "@visx/event";
import { GridRows } from "@visx/grid";
import { Group } from "@visx/group";
import { scaleLinear, scaleTime } from "@visx/scale";
import { Line, LinePath } from "@visx/shape";
import { TooltipWithBounds, defaultStyles, useTooltip } from "@visx/tooltip";
import type { AdsDay } from "@/lib/analytics/google-ads-report";
import { ChartWidth } from "./ChartWidth";

export const ADS_SERIES = [
  { key: "spend", label: "Ad spend", color: "var(--ads-spend)" },
  { key: "revenue", label: "Revenue", color: "var(--ads-revenue)" },
] as const;

export const ADS_SERIES_COLORS = "[--ads-spend:#f54900] [--ads-revenue:#009689] dark:[--ads-spend:#e76624] dark:[--ads-revenue:#00a888]";

const tooltipStyles: CSSProperties = {
  ...(defaultStyles as CSSProperties),
  backgroundColor: "var(--popover)",
  color: "var(--popover-foreground)",
  border: "1px solid var(--border)",
  boxShadow: "0 10px 25px rgba(0,0,0,0.15)",
  padding: "8px 10px",
  borderRadius: "8px",
  fontSize: "12px",
  position: "fixed",
  zIndex: 1000,
};

const toDate = (iso: string) => new Date(`${iso}T00:00:00`);

type Props = { days: AdsDay[]; formatMoney: (v: number) => string; height?: number };

function Chart({ days, formatMoney, width, height }: Props & { width: number; height: number }) {
  const narrow = width < 420;
  const margin = narrow ? { top: 12, right: 12, bottom: 28, left: 48 } : { top: 14, right: 72, bottom: 30, left: 60 };
  const innerWidth = Math.max(10, width - margin.left - margin.right);
  const innerHeight = Math.max(10, height - margin.top - margin.bottom);
  const { tooltipData, tooltipLeft, tooltipTop, showTooltip, hideTooltip } = useTooltip<AdsDay>();

  const xScale = useMemo(() => {
    const first = days[0] ? toDate(days[0].date) : new Date();
    const last = days.length ? toDate(days[days.length - 1].date) : new Date();
    return scaleTime({ domain: [first, last], range: [0, innerWidth] });
  }, [days, innerWidth]);

  const yScale = useMemo(() => {
    const hi = Math.max(0, ...days.map((d) => Math.max(d.spend, d.revenue)));
    return scaleLinear({ domain: [0, hi > 0 ? hi * 1.1 : 1], range: [innerHeight, 0], nice: true });
  }, [days, innerHeight]);

  const x = (d: AdsDay) => xScale(toDate(d.date)) ?? 0;

  const handleMove = (event: PointerEvent<SVGRectElement>) => {
    const pt = localPoint(event);
    if (!pt || !days.length) return;
    const px = pt.x - margin.left;
    let best = days[0];
    for (const d of days) if (Math.abs(x(d) - px) < Math.abs(x(best) - px)) best = d;
    showTooltip({ tooltipData: best, tooltipLeft: event.clientX, tooltipTop: event.clientY });
  };

  const last = days[days.length - 1];
  const endLabels = last && !narrow ? ADS_SERIES.map((s) => ({ ...s, y: yScale(last[s.key]) ?? 0 })) : [];
  if (endLabels.length === 2 && Math.abs(endLabels[0].y - endLabels[1].y) < 14) {
    const [upper, lower] = endLabels[0].y <= endLabels[1].y ? [endLabels[0], endLabels[1]] : [endLabels[1], endLabels[0]];
    upper.y = Math.min(upper.y, lower.y - 14);
  }

  const totals = ADS_SERIES.map((s) => `${s.label} ${formatMoney(days.reduce((sum, d) => sum + d[s.key], 0))}`).join(", ");

  return (
    <>
      <svg width={width} height={height} role="img" aria-label={`Ad spend and revenue by day; in the period: ${totals}`}>
        <Group left={margin.left} top={margin.top}>
          <GridRows scale={yScale} width={innerWidth} numTicks={4} stroke="var(--border)" strokeOpacity={0.6} />
          {ADS_SERIES.map((s) => (
            <LinePath
              key={s.key}
              data={days}
              x={x}
              y={(d) => yScale(d[s.key]) ?? 0}
              stroke={s.color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {days.length === 1 && ADS_SERIES.map((s) => <circle key={s.key} cx={x(days[0])} cy={yScale(days[0][s.key]) ?? 0} r={4} fill={s.color} />)}
          {endLabels.map((s) => (
            <text key={s.key} x={innerWidth + 8} y={s.y} dy={4} fontSize={11} fill="var(--muted-foreground)">
              {s.label}
            </text>
          ))}
          {tooltipData ? (
            <g pointerEvents="none">
              <Line
                from={{ x: x(tooltipData), y: 0 }}
                to={{ x: x(tooltipData), y: innerHeight }}
                stroke="var(--muted-foreground)"
                strokeOpacity={0.5}
              />
              {ADS_SERIES.map((s) => (
                <circle
                  key={s.key}
                  cx={x(tooltipData)}
                  cy={yScale(tooltipData[s.key]) ?? 0}
                  r={4}
                  fill={s.color}
                  stroke="var(--card)"
                  strokeWidth={2}
                />
              ))}
            </g>
          ) : null}
          <AxisLeft
            scale={yScale}
            numTicks={4}
            stroke="transparent"
            tickStroke="transparent"
            tickFormat={(v) => formatMoney(Number(v))}
            tickLabelProps={() => ({ fill: "var(--muted-foreground)", fontSize: narrow ? 10 : 11, textAnchor: "end", dx: -4, dy: 3 })}
          />
          <AxisBottom
            top={innerHeight}
            scale={xScale}
            {...(days.length <= 6 ? { tickValues: days.map((d) => toDate(d.date)) } : { numTicks: narrow ? 3 : 6 })}
            stroke="var(--border)"
            tickStroke="transparent"
            tickFormat={(v) => format(v as Date, "d MMM")}
            tickLabelProps={() => ({ fill: "var(--muted-foreground)", fontSize: narrow ? 10 : 11, textAnchor: "middle" })}
          />
          <rect width={innerWidth} height={innerHeight} fill="transparent" onPointerMove={handleMove} onPointerLeave={hideTooltip} />
        </Group>
      </svg>
      {tooltipData ? (
        <TooltipWithBounds left={tooltipLeft} top={tooltipTop} style={tooltipStyles}>
          <div className="text-muted-foreground">{format(toDate(tooltipData.date), "EEE d MMM yyyy")}</div>
          {ADS_SERIES.map((s) => (
            <div key={s.key} className="flex items-center gap-1.5 tabular-nums">
              <span aria-hidden className="inline-block h-0.5 w-3 rounded-full" style={{ backgroundColor: s.color }} />
              {s.label}: <span className="font-medium">{formatMoney(tooltipData[s.key])}</span>
            </div>
          ))}
        </TooltipWithBounds>
      ) : null}
    </>
  );
}

export function GoogleAdsDailyVisx(props: Props) {
  const height = props.height ?? 200;
  return (
    <div style={{ height }} className={`w-full ${ADS_SERIES_COLORS}`}>
      <ChartWidth>{({ width }) => (width > 0 ? <Chart {...props} width={width} height={height} /> : null)}</ChartWidth>
    </div>
  );
}
