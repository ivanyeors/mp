import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { parseYmd } from "@/components/ui/date-picker";
import { sgBuckets, sgDate } from "@/lib/analytics/sg-calendar";
import { buildSalesReport } from "@/lib/analytics/sold-lines";

vi.mock("../ChartWidth", () => ({ ChartWidth: ({ children }: { children: (size: { width: number }) => ReactNode }) => children({ width: 900 }) }));

const { ProductTimelineVisx } = await import("../ProductTimelineVisx");

function chartTexts(from: string, to: string, soldAt: string) {
  const report = buildSalesReport({
    orders: [{ soldAt, productRevenue: 321, lines: [{ group: "service", key: "service:x", label: "Service", units: 1, gross: 321, cost: 0 }] }],
    buckets: sgBuckets(from, to),
  });
  const products = report.timeline.parts.map((s) => ({ ...s, data: s.data.map((p) => ({ ...p, date: parseYmd(sgDate(p.date)) })) }));
  const html = renderToStaticMarkup(
    <ProductTimelineVisx products={products} viewMode="parts" dateRange={{ from: parseYmd(from), to: parseYmd(to) }} metric="revenue" currency="SGD" />,
  );
  return { html, texts: [...html.matchAll(/<text[^>]*>(?:<tspan[^>]*>)?([^<]+)/g)].map((m) => m[1]) };
}

describe("Sales over time", () => {
  it("labels part months with their days and keeps what sold in the first of them", () => {
    const { texts } = chartTexts("2026-08-05", "2026-10-17", "2026-08-05T00:00:00+08:00");
    expect(texts).toEqual(expect.arrayContaining(["5–31 Aug", "Sep", "1–17 Oct"]));
    expect(texts).not.toContain("Aug");
    expect(texts.slice(-3)).toEqual(["$321", "$0", "$0"]);
  });

  it("draws a range inside one month by day", () => {
    const { texts } = chartTexts("2026-09-05", "2026-09-10", "2026-09-10T23:59:59+08:00");
    expect(texts).toEqual(expect.arrayContaining(["5 Sep", "6 Sep", "10 Sep"]));
    expect(texts.slice(-6)).toEqual(["$0", "$0", "$0", "$0", "$0", "$321"]);
  });

  it("draws a single day as a dot, where a line would show nothing", () => {
    const { html, texts } = chartTexts("2026-09-05", "2026-09-05", "2026-09-05T12:00:00+08:00");
    expect(html.match(/<circle/g)).toHaveLength(1);
    expect(html).not.toContain("NaN");
    expect(texts).toContain("5 Sep");
    expect(texts.at(-1)).toBe("$321");
  });
});
