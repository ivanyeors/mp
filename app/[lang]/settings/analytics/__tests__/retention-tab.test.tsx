import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { lifecycleSummary } from "@/lib/crm/lifecycle-summary";
import { returningSummary } from "@/lib/crm/returning-customers";
import { ANALYTICS_TABS, RETENTION_PERIOD_NOTE, analyticsTabText, parseAnalyticsTab } from "../tabs";

vi.mock("../retention-actions", () => ({ getRetention: vi.fn(async () => ({ lifecycle: null, returning: null })) }));
const { RetentionTab, RetentionView } = await import("../RetentionTab");

const lifecycle = lifecycleSummary([
  { stage: "lead", detail: null, undated: false, customers: 500 },
  { stage: "new", detail: "delivered", undated: false, customers: 40 },
  { stage: "loyal", detail: "repeat_purchases", undated: false, customers: 300 },
  { stage: "at_risk", detail: "lapsed", undated: false, customers: 5 },
]);
const returning = returningSummary(
  [
    { cohort_month: "2025-06-01", first_buyers: 40, came_back: 10, via_readjustment: 6, via_purchase: 5 },
    { cohort_month: "2026-09-01", first_buyers: 12, came_back: 1, via_readjustment: 1, via_purchase: 0 },
  ],
  new Date("2026-12-19T04:00:00Z"),
);

type ViewProps = Parameters<typeof RetentionView>[0];
const view = (props: Partial<ViewProps> = {}) =>
  renderToStaticMarkup(<RetentionView lifecycle={lifecycle} returning={returning} customersHref="/en-sg/settings/customers" {...props} />);

describe("the Retention tab", () => {
  it("comes after Customers, opens from ?tab=retention and asks its question", () => {
    expect(ANALYTICS_TABS.slice(0, 6)).toEqual(["sales", "stock", "customers", "retention", "traffic", "ai-chat"]);
    expect(parseAnalyticsTab("retention")).toBe("retention");
    expect(analyticsTabText("retention", false)).toEqual({
      label: "Retention",
      question: "Where is each customer now, and who comes back?",
    });
    expect(RETENTION_PERIOD_NOTE).toMatch(/^The period doesn't apply here/);
  });

  it("shows the lifecycle chart open, one row per stage in funnel order, then Returning customers", () => {
    const html = view();
    const order = ["lead", "new", "loyal", "at_risk", "lost"].map((s) => html.indexOf(`data-stage="${s}"`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const toggles = [...html.matchAll(/<button[^>]*aria-expanded[^>]*>/g)].filter((m) => !m[0].includes('data-slot="popover-trigger"'));
    expect(toggles).toEqual([]);
    expect(html).toContain("Where each of your 845 customers is now.");
    expect(html.indexOf("Customer lifecycle")).toBeLessThan(html.indexOf("Returning customers"));
    expect(html).toContain("Of customers who first bought in Jun 2025, 25% came back within 12 months");
  });

  it("links each stage to the Customers list filtered to it, with Customers", () => {
    const html = view();
    const hrefs = [...html.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(
      ["lead", "new", "loyal", "at-risk", "lost"].map((s) => `/en-sg/settings/customers?stage=${s}`),
    );
    expect(html).toContain("Open them in Customers.");
    expect(html).not.toContain("Show them in the list");
    expect(html).toContain("Choose a stage to see them in Customers.");
  });

  it("draws plain rows, and never says choose a stage, without Customers", () => {
    const html = view({ customersHref: null });
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("href=");
    expect(html).not.toMatch(/choose a stage/i);
    expect(html).toContain('data-stage="at_risk"><div class="grid');
    expect(html).toContain("Where each of your 845 customers is now.<");
  });

  it("says Couldn't load in the card whose read failed, never zero or a blank card", () => {
    const noLifecycle = view({ lifecycle: null });
    expect(noLifecycle).toContain("Couldn&#x27;t load the customer lifecycle.");
    expect(noLifecycle).not.toContain("data-stage=");
    expect(noLifecycle).not.toMatch(/Where each of your/);
    expect(noLifecycle).toContain("Returning customers");
    expect(noLifecycle).not.toContain("Couldn&#x27;t load returning customers.");

    const noReturning = view({ returning: null });
    expect(noReturning).toContain("Couldn&#x27;t load returning customers.");
    expect(noReturning).toContain('data-stage="lead"');
    expect(noReturning).not.toContain("came back within 12 months");

    const neither = view({ lifecycle: null, returning: null });
    expect(neither).toContain("Couldn&#x27;t load the customer lifecycle.");
    expect(neither).toContain("Couldn&#x27;t load returning customers.");
    expect(neither).not.toMatch(/>0</);
  });

  it("says so when there are no customers", () => {
    const html = view({ lifecycle: lifecycleSummary([]), returning: returningSummary([], new Date("2026-12-19T04:00:00Z")) });
    expect(html).toContain("No customers yet.");
    expect(html).not.toContain("data-stage=");
    expect(html).not.toMatch(/Where each of your/);
    expect(html).toContain("No purchases on this site yet.");
  });

  it("shows skeletons while it loads", () => {
    const html = renderToStaticMarkup(<RetentionTab customersHref={null} />);
    expect(html).toContain('aria-busy="true"');
    expect(html.match(/data-slot="skeleton"/g)).toHaveLength(2);
    expect(html).not.toContain("Couldn");
  });
});
