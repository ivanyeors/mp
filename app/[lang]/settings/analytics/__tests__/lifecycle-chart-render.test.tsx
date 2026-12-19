import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { lifecycleSummary } from "@/lib/crm/lifecycle-summary";
import { LifecycleChart } from "../LifecycleChart";

const summary = lifecycleSummary([
  { stage: "lead", detail: null, undated: false, customers: 500 },
  { stage: "new", detail: "delivered", undated: false, customers: 40 },
  { stage: "new", detail: null, undated: true, customers: 1000 },
  { stage: "loyal", detail: "repeat_purchases", undated: true, customers: 300 },
  { stage: "at_risk", detail: "lapsed", undated: false, customers: 5 },
]);

const chart = () =>
  renderToString(
    <LifecycleChart summary={summary} stageHref={(s) => `/en-sg/settings/customers?stage=${s.replace("_", "-")}`} />,
  );

describe("Customer lifecycle chart", () => {
  it("draws one row per stage, in funnel order, each a link to that stage's list", () => {
    const html = chart();
    const order = ["lead", "new", "loyal", "at_risk", "lost"].map((s) => html.indexOf(`data-stage="${s}"`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain('href="/en-sg/settings/customers?stage=at-risk"');
  });

  it("names each row's stage, share and sub-statuses for a screen reader, and where the link goes", () => {
    const html = chart();
    expect(html).toContain('aria-label="New: 1,040 customers, 56% of all. Delivered 40, No dates yet 1,000. Open them in Customers."');
    expect(html).toContain("Loyal: 300 customers, 16% of all. Repeat purchases 300. 300 with no dates yet.");
    expect(html).toContain("Lost: 0 customers, 0% of all.");
    expect(html).not.toContain("aria-current");
    expect(html).not.toMatch(/Show them in the list|list below/);
  });

  it("lists the sub-statuses under the bar, and explains the hatching once", () => {
    const html = chart();
    expect(html).toContain("Delivered 40");
    expect(html).toContain("300 with no dates yet");
    expect(html).toContain("Hatched: no dates yet.");
  });

  it("says each stage in a few words at every width, with the full rule on hover", () => {
    const html = chart();
    for (const [short, rule] of [
      ["Hasn&#x27;t bought yet", "No purchase or attended booking yet"],
      ["Bought once", "1 purchase"],
      ["Bought twice, or came back for a re-adjustment", "2 or more purchases, or an attended re-adjustment booking"],
      ["No purchase or visit in over a year", "No purchase or attended booking for over 12 months (Lapsed over 24)"],
      ["Unsubscribed or unreachable", "Unsubscribed from marketing, or unreachable (email bounced, no mobile), with no purchase or attended booking since"],
    ]) {
      expect(html).toContain(`<p class="mt-0.5 pl-[18px] text-xs text-muted-foreground" title="${rule}.">${short}</p>`);
    }
  });

  it("draws plain rows, not links, when the chart is given no stage links", () => {
    const html = renderToString(<LifecycleChart summary={summary} stageHref={null} />);
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("href=");
    expect(html).not.toMatch(/Open them in Customers/);
    for (const s of ["lead", "new", "loyal", "at_risk", "lost"]) expect(html).toContain(`data-stage="${s}"><div class="grid`);
    expect(html).toMatch(/Delivered(<!-- -->)? (<!-- -->)?40/);
  });
});
