import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DocArticle } from "@/components/settings/doc-article";
import type { DocBlock } from "../types";
import { FINAL_URL_SUFFIX, GOOGLE_ADS_GUIDE, googleAdsGuideSections } from "../google-ads";
import { ADMIN_GUIDES } from "../guides";

const markdown = readFileSync(join(process.cwd(), "docs/google-ads-setup.md"), "utf8");
const sections = googleAdsGuideSections();

const words = (b: DocBlock): string =>
  "text" in b ? b.text : "items" in b ? b.items.map((i) => (typeof i === "string" ? i : i.label)).join(" ") : [...b.head, ...b.rows.flat()].join(" ");
const all = sections.flatMap((s) => s.blocks.map(words)).join(" ");

describe("Google Ads setup guide in Documentation", () => {
  it("is listed, at /settings/docs/google-ads", () => {
    expect(ADMIN_GUIDES.map((g) => g.slug)).toContain("google-ads");
    expect(GOOGLE_ADS_GUIDE.slug).toBe("google-ads");
  });

  it("has the same numbered steps as docs/google-ads-setup.md, in order", () => {
    const headings = [...markdown.matchAll(/^## \d+\. (.+)$/gm)].map((m) => m[1].trim());
    expect(headings).toHaveLength(7);
    expect(sections.map((s) => s.heading)).toEqual(headings);
  });

  it("gives the exact Final URL suffix and every variable the setup guide names", () => {
    expect(markdown).toContain(FINAL_URL_SUFFIX);
    expect(all).toContain(FINAL_URL_SUFFIX);
    const vars = new Set(markdown.match(/\b(?:GA4|GOOGLE)_[A-Z0-9_]+\b/g));
    expect(vars.size).toBeGreaterThanOrEqual(5);
    for (const v of vars) expect(all, v).toContain(v);
  });

  it("links to the Traffic & search tab with the locale", () => {
    const html = renderToStaticMarkup(createElement(DocArticle, { sections, to: (href: string) => `/en-US${href}` }));
    expect(html).toContain('href="#suffix"');
    expect(html).toContain('href="/en-US/settings/analytics?tab=traffic"');
  });
});
