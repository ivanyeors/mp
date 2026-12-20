import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { CustomerOverviewRow } from "@/lib/crm/customer-overview";
import { parseCustomerFilters } from "@/lib/crm/customer-filters";
import { lifecycleSummary, type LifecycleSummary } from "@/lib/crm/lifecycle-summary";
import type { CustomerSegment } from "@/lib/crm/segment-rules";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/customers",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const { CustomersClient } = await import("../customers-client");

const SUMMARY = lifecycleSummary([
  { stage: "lead", detail: null, undated: false, customers: 705 },
  { stage: "new", detail: "delivered", undated: false, customers: 1040 },
  { stage: "loyal", detail: "repeat_purchases", undated: false, customers: 344 },
  { stage: "at_risk", detail: "lapsed", undated: false, customers: 85 },
  { stage: "lost", detail: null, undated: false, customers: 12 },
]);

const segment = (i: number): CustomerSegment => ({
  id: `s${i}`,
  name: `Segment ${String(i).padStart(2, "0")}`,
  params: { last_order: `over:${i}` },
  ignored: [],
  needsReview: false,
  count: i * 10,
  createdBy: null,
  createdAt: "2026-10-20T00:00:00Z",
  updatedAt: "2026-10-20T00:00:00Z",
});
const SEGMENTS_21 = Array.from({ length: 21 }, (_, i) => segment(i + 1));

const row = {
  id: "c1",
  email: "ana@x.test",
  first_name: "Ana",
  last_name: "Tan",
  tags: [],
  total_orders: 1,
  total_spent: 0,
  created_at: "2025-01-01T00:00:00Z",
  has_account: false,
  from_shopify: false,
  account_providers: [],
  open_followups: 0,
  lifecycle_stage: "loyal",
} as unknown as CustomerOverviewRow;

const listFor = (
  url: string,
  {
    lifecycle = SUMMARY,
    segments = SEGMENTS_21,
    retentionHref,
  }: { lifecycle?: LifecycleSummary | null; segments?: CustomerSegment[]; retentionHref?: string } = {},
) => {
  const { filters } = parseCustomerFilters(new URLSearchParams(url));
  return renderToString(
    <CustomersClient
      initialData={{ customers: { ok: true, rows: [row], total: 1, page: 1, limit: 20 } }}
      initialFilters={filters}
      lifecycle={lifecycle}
      retentionHref={retentionHref}
      initialSegments={segments}
      canEdit
    />,
  );
};

const chipRow = (html: string) => {
  const start = html.indexOf('aria-label="Lifecycle stages"');
  if (start < 0) return null;
  return html.slice(start, html.indexOf("</section>", start));
};
const chip = (html: string, stage: string) => html.match(new RegExp(`<a[^>]*data-stage="${stage}"[^>]*>[\\s\\S]*?</a>`))?.[0] ?? "";
const text = (fragment: string) => fragment.replace(/<[^>]*>/g, "").replace(/<!-- -->/g, "");
const STAGES = ["all", "lead", "new", "loyal", "at_risk", "lost"];
const segmentChips = (html: string) => [...html.matchAll(/<span class="truncate font-medium">(Segment \d\d)<\/span>/g)].map((m) => m[1]);

describe("the top of the Customers list (PRD-crm-retention-loop 13)", () => {
  it("puts the search box first, then the stage chips, then the Segments, then the list", () => {
    const html = listFor("");
    const search = html.indexOf('aria-label="Search customers"');
    const chips = html.indexOf('aria-label="Lifecycle stages"');
    const segments = html.indexOf('aria-label="Segments"');
    const list = html.indexOf("<table");
    expect(search).toBeGreaterThan(-1);
    expect([search, chips, segments, list].every((i) => i > -1)).toBe(true);
    expect(search).toBeLessThan(chips);
    expect(chips).toBeLessThan(segments);
    expect(segments).toBeLessThan(list);
  });

  it("no longer shows the Customer lifecycle or Returning customers cards", () => {
    const html = listFor("");
    expect(html).not.toContain("Customer lifecycle");
    expect(html).not.toContain("Returning customers");
    expect(html).not.toContain("Hatched: no dates yet");
  });

  it("makes the search box a named search field, with the placeholder still saying name or email", () => {
    const html = listFor("");
    const input = html.match(/<input[^>]*aria-label="Search customers"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('type="search"');
    expect(input).toContain('placeholder="Search name or email"');
    expect(html).toMatch(/max-w-xl/);
  });

  it("shows the clear button only while the box holds text", () => {
    expect(listFor("search=mei")).toMatch(/<button[^>]*aria-label="Clear search"/);
    expect(listFor("")).not.toContain('aria-label="Clear search"');
  });
});

describe("the stage chips", () => {
  it("shows All and the five stages in funnel order, each with its count from the summary", () => {
    const html = chipRow(listFor(""))!;
    const at = STAGES.map((s) => html.indexOf(`data-stage="${s}"`));
    expect(at.every((i) => i > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(STAGES.map((s) => text(chip(html, s)))).toEqual([
      "All2,186",
      "Lead705",
      "New1,040",
      "Loyal344",
      "At risk85",
      "Lost12",
    ]);
  });

  it("reads a dash, never 0, when the summary failed, and still links each chip", () => {
    const html = chipRow(listFor("", { lifecycle: null }))!;
    for (const s of STAGES) {
      expect(text(chip(html, s))).toMatch(/—count unavailable$/);
      expect(text(chip(html, s))).not.toMatch(/\d/);
    }
    expect(chip(html, "at_risk")).toContain('href="/en-sg/settings/customers?stage=at-risk"');
  });

  it("is left out when there are no customers at all", () => {
    expect(chipRow(listFor("", { lifecycle: lifecycleSummary([]) }))).toBeNull();
  });

  it("links each chip to its stage's list, and All to the plain list", () => {
    const html = chipRow(listFor(""))!;
    expect(chip(html, "all")).toContain('href="/en-sg/settings/customers"');
    expect(chip(html, "lead")).toContain('href="/en-sg/settings/customers?stage=lead"');
    expect(chip(html, "at_risk")).toContain('href="/en-sg/settings/customers?stage=at-risk"');
    expect(chip(html, "lost")).toContain('href="/en-sg/settings/customers?stage=lost"');
  });

  it("gives each stage its short rule as a title and a colour dot", () => {
    const html = chipRow(listFor(""))!;
    expect(chip(html, "at_risk")).toContain('title="No purchase or visit in over a year"');
    expect(chip(html, "lead")).toContain('title="Hasn&#x27;t bought yet"');
    expect(chip(html, "at_risk")).toMatch(/<span class="[^"]*bg-amber-500[^"]*" aria-hidden="true">/);
  });

  it("marks All when no stage is chosen", () => {
    const html = chipRow(listFor(""))!;
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(chip(html, "all")).toContain('aria-current="true"');
  });

  it("marks the one stage the list is filtered to", () => {
    const html = chipRow(listFor("stage=at-risk"))!;
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(chip(html, "at_risk")).toContain('aria-current="true"');
    expect(chip(html, "at_risk")).toContain("border-primary");
    expect(chip(html, "all")).not.toContain("border-primary");
  });

  it("marks no chip for several stages or a sub-status", () => {
    expect(chipRow(listFor("stage=at-risk,lost"))).not.toContain("aria-current");
    expect(chipRow(listFor("stage=at-risk:lapsed"))).not.toContain("aria-current");
  });

  it("scrolls sideways inside its own row on a phone, with 44 px chips", () => {
    const html = listFor("");
    const section = html.match(/<section aria-label="Lifecycle stages" class="([^"]*)"/)?.[1] ?? "";
    expect(section.split(" ")).toEqual(expect.arrayContaining(["relative", "max-md:overflow-x-auto", "max-md:w-[calc(100%+1.5rem)]"]));
    for (const s of STAGES) expect(chip(chipRow(html)!, s)).toMatch(/class="[^"]*\bmax-md:min-h-11\b[^"]*\bshrink-0\b|class="[^"]*\bshrink-0\b[^"]*\bmax-md:min-h-11\b/);
  });

  it("links to the Retention tab on Analytics only when the page passes the href", () => {
    const html = chipRow(listFor("", { retentionHref: "/en-sg/settings/analytics?tab=retention" }))!;
    expect(html).toMatch(/<a[^>]*href="\/en-sg\/settings\/analytics\?tab=retention"[^>]*>Lifecycle and retention/);
    expect(chipRow(listFor(""))).not.toContain("Lifecycle and retention");
  });
});

describe("the Segments row, collapsed", () => {
  it("shows the first 5 Segments and +N more", () => {
    const html = listFor("");
    expect(segmentChips(html)).toEqual(["Segment 01", "Segment 02", "Segment 03", "Segment 04", "Segment 05"]);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-label="Show 16 more Segments"[^>]*>\+16 more<\/button>/);
  });

  it("adds the chosen Segment when it is not among the first 5", () => {
    const html = listFor("last_order=over:12");
    expect(segmentChips(html)).toEqual(["Segment 01", "Segment 02", "Segment 03", "Segment 04", "Segment 05", "Segment 12"]);
    expect(html).toContain("+15 more");
    expect(html).toMatch(/<a[^>]*aria-current="true"[^>]*><span class="truncate font-medium">Segment 12</);
  });

  it("does not show the chosen Segment twice when it is among the first 5", () => {
    const html = listFor("last_order=over:3");
    expect(segmentChips(html)).toEqual(["Segment 01", "Segment 02", "Segment 03", "Segment 04", "Segment 05"]);
    expect(html).toContain("+16 more");
  });

  it("offers no toggle with 5 Segments or fewer", () => {
    const html = listFor("", { segments: SEGMENTS_21.slice(0, 5) });
    expect(segmentChips(html)).toHaveLength(5);
    expect(html).not.toContain(" more</button>");
    expect(html).not.toContain("Show fewer");
  });

  it("keeps Save as Segment beside the collapsed row", () => {
    expect(listFor("readjusted=never")).toContain("Save as Segment");
  });
});
