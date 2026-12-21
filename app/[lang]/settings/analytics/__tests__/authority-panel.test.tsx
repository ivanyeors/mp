import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { load } from "cheerio";
import { DR_CREDIT } from "@/lib/seo-metrics/ahrefs-dr";
import type { AuthorityData } from "../AuthorityPanel";

vi.mock("../links-actions", () => ({ getAuthority: vi.fn(), addCompetitor: vi.fn(), removeCompetitor: vi.fn() }));
const { AuthorityView } = await import("../AuthorityPanel");

const DATA: AuthorityData = {
  range: "3m",
  from: "2026-09-06",
  to: "2026-12-05",
  changeDays: 28,
  maxCompetitors: 20,
  own: {
    domain: "mpillow.com",
    current: 23.4,
    date: "2026-11-30",
    change: 3.4,
    series: [
      { date: "2026-11-09", value: 21 },
      { date: "2026-11-16", value: 22 },
      { date: "2026-11-30", value: 23.4 },
    ],
  },
  competitors: [
    { domain: "rival.sg", label: "Rival", current: 61.7, date: "2026-11-30", change: 0.9, overLimit: false },
    { domain: "small.sg", label: null, current: 8.3, date: "2026-11-30", change: -2.6, overLimit: false },
    { domain: "new.sg", label: null, current: null, date: null, change: null, overLimit: false },
  ],
};
const FIGURES = ["23.4", "+3.4", "61.7", "+0.9", "8.3", "-2.6"];

function uncreditedFigures(html: string, figures: string[]) {
  const $ = load(html);
  const credited = (el: Parameters<typeof $>[0]) =>
    $(el)
      .closest("[data-dr-credit]")
      .find(`a[href="${DR_CREDIT.href}"]`)
      .filter((_, a) => $(a).text().trim() === "Domain Rating by Ahrefs").length > 0;
  const shown = new Set<string>();
  const missing: string[] = [];
  $("*")
    .contents()
    .each((_, node) => {
      if (node.type !== "text") return;
      const text = $(node).text();
      for (const figure of figures.filter((f) => text.includes(f))) {
        shown.add(figure);
        if (!credited(node.parent!)) missing.push(`${figure} in "${text.trim()}"`);
      }
    });
  return { shown: [...shown].sort(), missing };
}

describe("Domain Rating panel", () => {
  it("shows every Domain Rating figure next to the linked 'Domain Rating by Ahrefs' credit", () => {
    const html = renderToString(<AuthorityView canEdit data={DATA} onChange={() => {}} />);
    expect(DR_CREDIT).toEqual({ text: "Domain Rating by Ahrefs", href: "https://ahrefs.com/" });
    const { shown, missing } = uncreditedFigures(html, FIGURES);
    expect(shown).toEqual([...FIGURES].sort());
    expect(missing).toEqual([]);
  });

  it("says when our figure and the competitors' figures arrive, and how to add a competitor", () => {
    const html = renderToString(
      <AuthorityView
        canEdit
        data={{ ...DATA, own: { ...DATA.own, current: null, date: null, change: null, series: [] }, competitors: [] }}
        onChange={() => {}}
      />,
    );
    expect(html).toContain("No Domain Rating yet");
    expect(html).toContain("after the next weekly run");
    expect(html).toContain("No competitors tracked yet. Add a competitor&#x27;s website below");
    expect(load(html)("a[href]").length).toBe(0);
  });

  it("waits for a new competitor's first figure, and stops adding at 20", () => {
    const twenty = Array.from({ length: 20 }, (_, i) => ({
      domain: `rival${i}.sg`,
      label: null,
      current: null,
      date: null,
      change: null,
      overLimit: false,
    }));
    const $ = load(renderToString(<AuthorityView canEdit data={{ ...DATA, competitors: twenty }} onChange={() => {}} />));
    expect($("body").text()).toContain("After the next weekly run");
    expect($("body").text()).toContain("20 is the most Ahrefs' licence allows");
    expect($('button[type="submit"]').attr("disabled")).toBeDefined();
  });

  it("shows no figure for a competitor over the limit, saying it is not asked for", () => {
    const over = { domain: "late.sg", label: null, current: 44, date: "2026-11-02", change: 1, overLimit: true };
    const $ = load(renderToString(<AuthorityView canEdit data={{ ...DATA, competitors: [...DATA.competitors, over] }} onChange={() => {}} />));
    expect($("body").text()).toContain("Not asked: over the limit of 20, remove one to include it");
    expect($("[data-dr]").filter((_, el) => $(el).text() === "44").length).toBe(0);
  });
});
