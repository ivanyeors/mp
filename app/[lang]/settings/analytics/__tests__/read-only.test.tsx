import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { load } from "cheerio";
import type { ComponentProps } from "react";
import type { AuthorityData } from "../AuthorityPanel";
import type { ReferringDomainsData } from "../ReferringDomainsPanel";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("../links-actions", () => ({
  getAuthority: vi.fn(),
  addCompetitor: vi.fn(),
  removeCompetitor: vi.fn(),
  getReferringDomains: vi.fn(),
}));
vi.mock("../seo-actions", () => ({
  createSeoAnnotation: vi.fn(),
  deleteSeoAnnotation: vi.fn(),
  getChannelMix: vi.fn(),
  getCrawlerActivity: vi.fn(),
  getSeoAnnotations: vi.fn(),
  getAiAnswers: vi.fn(),
  getPageIndexing: vi.fn(),
  getSearchQueries: vi.fn(),
  getSearchVisibility: vi.fn(),
  importAiReports: vi.fn(),
  addTargetQuery: vi.fn(),
  removeTargetQuery: vi.fn(),
}));

const { AuthorityView } = await import("../AuthorityPanel");
const { ReferringDomainsView } = await import("../ReferringDomainsPanel");
const { AiAnswersPanel, AnnotationsPanel, QueriesPanel } = await import("../SearchVisibilityCard");

const AUTHORITY: AuthorityData = {
  range: "3m",
  from: "2026-09-06",
  to: "2026-12-05",
  changeDays: 28,
  maxCompetitors: 20,
  own: { domain: "mpillow.com", current: 23.4, date: "2026-11-30", change: 3.4, series: [] },
  competitors: [{ domain: "rival.sg", label: "Rival", current: 61.7, date: "2026-11-30", change: 0.9, overLimit: false }],
};
const LINKS: ReferringDomainsData = {
  range: "3m",
  from: "2026-09-06",
  to: "2026-12-05",
  hasData: true,
  lostAfterDays: 13,
  referralProblem: null,
  latestBingPull: "2026-12-01",
  live: 7,
  newInRange: 2,
  lostInRange: 1,
  bySource: [{ source: "bing", live: 5, newInRange: 1 }],
  newDomains: [],
  lostDomains: [],
};
const QUERIES = {
  hasData: true,
  watchlist: [
    {
      query: "orthopedic pillow singapore",
      position: 4.2,
      previousPosition: 5.1,
      spark: [5, 4],
      clicks: 12,
      impressions: 340,
      topPage: "https://mpillow.com/en-sg/shop",
      competingPages: [],
    },
  ],
  queryMovers: { gainers: [], losers: [] },
  pageMovers: { gainers: [], losers: [] },
} as unknown as ComponentProps<typeof QueriesPanel>["queries"];
const ANNOTATIONS = [{ id: "a1", date: "2026-11-02", label: "Listicle live", category: "seo", url: null }] as ComponentProps<
  typeof AnnotationsPanel
>["annotations"];

const noop = () => {};
const views = (canEdit: boolean) => ({
  "Domain Rating": <AuthorityView canEdit={canEdit} data={AUTHORITY} onChange={noop} />,
  "Domain Rating, none tracked": <AuthorityView canEdit={canEdit} data={{ ...AUTHORITY, competitors: [] }} onChange={noop} />,
  "Referring domains": <ReferringDomainsView canEdit={canEdit} data={LINKS} onImported={noop} />,
  "Referring domains, empty": <ReferringDomainsView canEdit={canEdit} data={{ ...LINKS, hasData: false }} onImported={noop} />,
  "Target searches": <QueriesPanel canEdit={canEdit} queries={QUERIES} onChange={noop} />,
  "AI answers": <AiAnswersPanel canEdit={canEdit} ai={null} onImported={noop} />,
  Annotations: <AnnotationsPanel canEdit={canEdit} annotations={ANNOTATIONS} onChange={noop} />,
});

function controls(html: string) {
  const $ = load(html);
  return {
    forms: $("form").length,
    inputs: $("input, select, textarea").length,
    buttons: $("button")
      .toArray()
      .map((b) => $(b).attr("aria-label") ?? $(b).text().trim()),
    text: $.root().text(),
  };
}

describe("Analytics without analytics-edit", () => {
  for (const [name, el] of Object.entries(views(false))) {
    it(`${name}: shows the figures with nothing to add, remove or upload`, () => {
      const { forms, inputs, buttons, text } = controls(renderToString(el));
      expect(forms).toBe(0);
      expect(inputs).toBe(0);
      expect(buttons.filter((b) => /Stop tracking|Delete annotation|^Track$|^Add$/.test(b))).toEqual([]);
      expect(text).not.toMatch(/below|Upload/);
    });
  }

  it("still shows what each panel holds", () => {
    const html = Object.values(views(false)).map((el) => renderToString(el)).join("");
    for (const shown of ["Rival (rival.sg)", "Linking to us", "orthopedic pillow singapore", "Listicle live", "No AI-answer reports"]) {
      expect(html).toContain(shown);
    }
  });
});

describe("Analytics with analytics-edit", () => {
  it("offers Track, Stop tracking, Add, Delete and the uploads", () => {
    const all = Object.values(views(true)).map((el) => controls(renderToString(el)));
    const buttons = all.flatMap((c) => c.buttons);
    expect(buttons).toEqual(
      expect.arrayContaining([
        "Stop tracking rival.sg",
        "Stop tracking orthopedic pillow singapore",
        "Delete annotation: Listicle live",
        "Track",
        "Add",
      ]),
    );
    const html = Object.values(views(true)).map((el) => renderToString(el)).join("");
    expect(html).toContain('id="links-report-upload"');
    expect(html).toContain('id="ai-report-upload"');
  });
});
