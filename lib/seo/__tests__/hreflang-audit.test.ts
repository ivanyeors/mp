import { describe, expect, it } from "vitest";
import { pageSeo, sitemapAlternates } from "@/lib/seo/hreflang-audit";

describe("hreflang audit parsing", () => {
  it("reads robots, canonical and React's hrefLang links from a page head", () => {
    const html = `<html><head><meta name="robots" content="noindex, follow"/><link rel="canonical" href="https://x.test/en-sg/a?type=b&amp;c=d"/><link rel="alternate" hrefLang="zh-SG" href="https://x.test/zh-sg/a"/></head><body><link rel="alternate" hreflang="fr" href="https://x.test/fr"/></body></html>`;
    const seo = pageSeo(200, null, html);
    expect(seo.noindex).toBe(true);
    expect(seo.canonical).toBe("https://x.test/en-sg/a?type=b&c=d");
    expect([...seo.alternates]).toEqual([["zh-SG", "https://x.test/zh-sg/a"]]);
  });

  it("treats an X-Robots-Tag noindex header as noindex", () => {
    expect(pageSeo(200, "noindex", "<head></head>").noindex).toBe(true);
    expect(pageSeo(200, null, "<head></head>").noindex).toBe(false);
  });

  it("reads each sitemap URL's alternates", () => {
    const xml = `<urlset><url><loc>https://x.test/en-sg/a?type=b&amp;c=d</loc><xhtml:link rel="alternate" hreflang="zh-SG" href="https://x.test/zh-sg/a" /></url></urlset>`;
    expect(sitemapAlternates(xml).get("https://x.test/en-sg/a?type=b&c=d")?.get("zh-SG")).toBe("https://x.test/zh-sg/a");
  });
});
