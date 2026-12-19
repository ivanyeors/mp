import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { lifecycleSummary } from "@/lib/crm/lifecycle-summary";
import { LifecycleCard, LifecycleChart } from "../lifecycle-card";

const summary = lifecycleSummary([
  { stage: "lead", detail: null, undated: false, customers: 500 },
  { stage: "new", detail: "delivered", undated: false, customers: 40 },
  { stage: "new", detail: null, undated: true, customers: 1000 },
  { stage: "loyal", detail: "repeat_purchases", undated: true, customers: 300 },
  { stage: "at_risk", detail: "lapsed", undated: false, customers: 5 },
]);

const card = (activeStage: Parameters<typeof LifecycleCard>[0]["activeStage"] = null) =>
  renderToString(
    <LifecycleCard
      summary={summary}
      activeStage={activeStage}
      stageHref={(s) => `/en-sg/settings/customers?stage=${s.replace("_", "-")}`}
      onChooseStage={() => {}}
    />,
  );

describe("Customer lifecycle card", () => {
  it("draws one row per stage, in funnel order, each a link to that stage's list", () => {
    const html = card();
    const order = ["lead", "new", "loyal", "at_risk", "lost"].map((s) => html.indexOf(`data-stage="${s}"`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain('href="/en-sg/settings/customers?stage=at-risk"');
    expect(html).toContain("Where each of your 1,845 customers is now. Choose a stage to list them.");
  });

  it("names each row's stage, share and sub-statuses for a screen reader", () => {
    const html = card();
    expect(html).toContain('aria-label="New: 1,040 customers, 56% of all. Delivered 40, No dates yet 1,000. Show them in the list."');
    expect(html).toContain("Loyal: 300 customers, 16% of all. Repeat purchases 300. 300 with no dates yet.");
    expect(html).toContain("Lost: 0 customers, 0% of all.");
  });

  it("lists the sub-statuses under the bar, and explains the hatching once", () => {
    const html = card();
    expect(html).toContain("Delivered 40");
    expect(html).toContain("300 with no dates yet");
    expect(html).toContain("Hatched: no dates yet.");
  });

  it("marks the stage the list is filtered to", () => {
    const html = card("loyal");
    expect(html).toMatch(/aria-current="true"[^>]*>|data-stage="loyal"><a[^>]*aria-current="true"/);
    expect(html).toContain("Showing them in the list; choose again to show everyone.");
  });

  it("starts collapsed to a one-line summary at every width", () => {
    const html = card();
    expect(html).toMatch(/1,845<\/span> customers, <span[^>]*>300 \(16%\)<\/span> Loyal/);
    const toggle = html.match(/<button[^>]*aria-expanded="false"[^>]*>/)?.[0];
    expect(toggle).toBeDefined();
    expect(toggle).not.toContain("md:hidden");
    expect(html).toMatch(/<div class="pt-2 max-md:pb-3 hidden">/);
    expect(html).not.toContain("max-md:hidden\">");
  });

  it("says each stage in a few words at every width, with the full rule on hover", () => {
    const html = card();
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

  it("is left out with no Customers", () => {
    const html = renderToString(
      <LifecycleCard summary={lifecycleSummary([])} activeStage={null} stageHref={() => "#"} onChooseStage={() => {}} />,
    );
    expect(html).toBe("");
  });

  it("draws plain rows, not links, when the chart is given no stage links", () => {
    const html = renderToString(<LifecycleChart summary={summary} stageHref={null} />);
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("href=");
    expect(html).not.toContain("aria-current");
    expect(html).not.toMatch(/Show them in the list|Open them in Customers/);
    for (const s of ["lead", "new", "loyal", "at_risk", "lost"]) expect(html).toContain(`data-stage="${s}"><div class="grid`);
    expect(html).toMatch(/Delivered(<!-- -->)? (<!-- -->)?40/);
  });

  it("is a plain link to the stage's list when there is no in-page handler", () => {
    const html = renderToString(
      <LifecycleChart summary={summary} stageHref={(s) => `/en-sg/settings/customers?stage=${s.replace("_", "-")}`} />,
    );
    expect(html).toContain('href="/en-sg/settings/customers?stage=at-risk"');
    expect(html).toContain("Open them in Customers.");
    expect(html).not.toContain("Show them in the list.");
  });
});
