import { describe, expect, it } from "vitest";
import {
  internalLinks,
  pageIssues,
  parsePage,
  robotsDisallowed,
  runSiteAudit,
  type AuditTarget,
  type FailedAudit,
  type SiteAuditRow,
  type SiteAuditStore,
  type StoredAudit,
} from "@/lib/seo-metrics/site-audit";

const ORIGIN = "https://www.mpillow.com";
const NOW = "2026-12-07T02:00:00.000Z";
const NEXT_WEEK = "2026-12-14T02:00:00.000Z";
const LANGS = (path: string) => ({
  "en-US": `${ORIGIN}/en-sg${path}`,
  "zh-CN": `${ORIGIN}/zh-sg${path}`,
  "x-default": `${ORIGIN}/en-sg${path}`,
});
const target = (path: string): AuditTarget => ({ url: `${ORIGIN}/en-sg${path}`, languages: LANGS(path) });

function cleanPage(path: string, body = "") {
  const hreflang = Object.entries(LANGS(path))
    .map(([lang, href]) => `<link rel="alternate" hreflang="${lang}" href="${href}"/>`)
    .join("");
  return `<!DOCTYPE html><html><head><title>Custom pillows fitted to you &amp; your sleep | Mpillow</title>
<meta name="description" content="Pillows fitted to your neck and shoulders in Singapore."/>
<link rel="canonical" href="${ORIGIN}/en-sg${path}"/>${hreflang}
<script type="application/ld+json">{"@type":"Organization"}</script></head>
<body><svg><title>icon</title></svg><h1>Mpillow</h1><img src="/a.webp" alt=""/>${body}</body></html>`;
}

describe("reading a page", () => {
  it("finds the head tags in any attribute order and ignores titles inside SVG and links inside scripts", () => {
    const page = parsePage(
      `<html><head><meta content="noindex, follow" name="robots"><link href="/en-sg/x" rel="canonical">
       <title>A &#x27;quoted&#x27; title</title><script>document.write('<a href="/in-script">x</a>')</script>
       <script type="application/ld+json">{"broken": </script></head>
       <body><svg><title>Arrow</title></svg><a href='/en-sg/shop#top'>Shop</a><img src="x.png"><img alt="" src="y.png"></body></html>`,
    );
    expect(page).toEqual({
      title: "A 'quoted' title",
      metaDescription: null,
      robots: "noindex, follow",
      canonical: "/en-sg/x",
      hreflang: {},
      h1Count: 0,
      jsonLdInvalid: 1,
      imagesWithoutAlt: 1,
      links: ["/en-sg/shop#top"],
    });
  });

  it("keeps only same-host links that robots.txt allows, without the fragment", () => {
    const page = parsePage(
      `<a href="/en-sg/shop#reviews">a</a><a href="https://other.sg/x">b</a><a href="mailto:hi@mpillow.com">c</a>
       <a href="/en-sg/settings/orders">d</a><a href="/en-sg/account">e</a><a href="/api/faq">f</a><a href="/en-sg/guides/neck-pain">g</a>`,
    );
    expect(internalLinks(page, `${ORIGIN}/en-sg`, robotsDisallowed())).toEqual([
      `${ORIGIN}/en-sg/shop`,
      `${ORIGIN}/en-sg/guides/neck-pain`,
    ]);
  });
});

describe("what counts as an issue", () => {
  const ok = { status: 200, location: null, robotsHeader: null };

  it("a clean page has none", () => {
    expect(pageIssues(target("/shop"), ok, parsePage(cleanPage("/shop")), [])).toEqual([]);
  });

  it("names each problem on a page, once", () => {
    const html = `<html><head><title>${"Long title ".repeat(8)}</title><meta name="description" content="${"d".repeat(161)}">
      <link rel="canonical" href="${ORIGIN}/en-sg/other"><link rel="alternate" hreflang="en-US" href="${ORIGIN}/en-sg/shop">
      <script type="application/ld+json">{oops}</script></head><body><img src="a.png"><img src="b.png"></body></html>`;
    const found = pageIssues(target("/shop"), { ...ok, robotsHeader: "noindex" }, parsePage(html), [
      { url: `${ORIGIN}/en-sg/gone`, status: 404 },
    ]);
    expect(found.map((f) => [f.code, f.detail])).toEqual([
      ["noindex", "noindex"],
      ["canonical_elsewhere", `${ORIGIN}/en-sg/other`],
      ["title_too_long", "87 characters"],
      ["meta_description_too_long", "161 characters"],
      ["h1_missing", ""],
      ["hreflang_missing", "x-default, zh-CN"],
      ["structured_data_invalid", "1 JSON-LD block(s) do not parse"],
      ["img_alt_missing", "2 image(s)"],
      ["broken_internal_links", `${ORIGIN}/en-sg/gone (404)`],
    ]);
  });

  it("a redirecting or failing sitemap page is that one issue, not a pile of missing tags", () => {
    expect(pageIssues(target("/old"), { status: 308, location: "/en-sg/new", robotsHeader: null }, null, [])).toEqual([
      { code: "redirect", detail: "308 → /en-sg/new" },
    ]);
    expect(pageIssues(target("/gone"), { status: 404, location: null, robotsHeader: null }, null, [])).toEqual([
      { code: "http_status", detail: "404" },
    ]);
  });
});

type Row = StoredAudit | SiteAuditRow | (StoredAudit & FailedAudit);

function memoryStore(seed: StoredAudit[] = []) {
  const rows = new Map<string, Row>(seed.map((r) => [r.url, r]));
  const store: SiteAuditStore = {
    async existing() {
      return [...rows.values()].map(({ url, in_sitemap, status_code, issues, attempted_at }) => ({
        url,
        in_sitemap,
        status_code,
        issues,
        attempted_at,
      }));
    },
    async upsert(batch) {
      for (const r of batch) rows.set(r.url, r);
    },
    async recordFailures(batch) {
      for (const r of batch) rows.set(r.url, { status_code: null, issues: [], ...rows.get(r.url), ...r });
    },
    async setInSitemap(urls, inSitemap) {
      for (const url of urls) rows.set(url, { ...rows.get(url)!, in_sitemap: inSitemap } as Row);
    },
  };
  return { store, rows };
}

function fakeSite(pages: Record<string, { status: number; html?: string; location?: string }>) {
  const asked: { url: string; method: string }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    asked.push({ url, method: String(init.method) });
    if (!url.startsWith(ORIGIN)) throw new Error(`left the site: ${url}`);
    const page = pages[url] ?? { status: 200, html: "" };
    if (page.status === 0) throw new Error("connect ECONNREFUSED");
    return new Response(init.method === "HEAD" ? null : (page.html ?? ""), {
      status: page.status,
      headers: page.location ? { location: page.location } : {},
    });
  }) as unknown as typeof fetch;
  return { fetchImpl, asked };
}

describe("the weekly crawl", () => {
  const shop = `${ORIGIN}/en-sg/shop`;
  const guide = `${ORIGIN}/en-sg/guides/neck-pain`;

  it("audits each sitemap page, checks each internal link once, and never leaves the site", async () => {
    const { store, rows } = memoryStore();
    const { fetchImpl, asked } = fakeSite({
      [shop]: { status: 200, html: cleanPage("/shop", `<a href="/en-sg/gone">x</a><a href="https://elsewhere.sg/">y</a><a href="/en-sg/guides/neck-pain">z</a>`) },
      [guide]: { status: 200, html: cleanPage("/guides/neck-pain", `<a href="/en-sg/gone">x</a>`) },
      [`${ORIGIN}/en-sg/gone`]: { status: 404 },
    });
    const result = await runSiteAudit(store, { targets: [target("/shop"), target("/guides/neck-pain")], now: NOW, fetchImpl, concurrency: 1 });

    expect(result).toEqual({ ok: true, audited: 2, issues: 2, failed: 0, remaining: 0 });
    expect(asked.filter((a) => a.url === `${ORIGIN}/en-sg/gone`)).toHaveLength(1);
    expect(asked.every((a) => a.url.startsWith(ORIGIN))).toBe(true);
    expect(rows.get(shop)?.issues).toEqual([
      { code: "broken_internal_links", detail: `${ORIGIN}/en-sg/gone (404)`, since: NOW },
    ]);
    expect((rows.get(shop) as SiteAuditRow).title).toBe("Custom pillows fitted to you & your sleep | Mpillow");
  });

  it("keeps an issue's first-seen date while it lasts, and drops it once fixed", async () => {
    const { store, rows } = memoryStore();
    const broken = fakeSite({ [shop]: { status: 200, html: cleanPage("/shop").replace(/<h1>Mpillow<\/h1>/, "") } });
    await runSiteAudit(store, { targets: [target("/shop")], now: NOW, fetchImpl: broken.fetchImpl });
    await runSiteAudit(store, { targets: [target("/shop")], now: NEXT_WEEK, fetchImpl: broken.fetchImpl });
    expect(rows.get(shop)?.issues).toEqual([{ code: "h1_missing", detail: "", since: NOW }]);

    const fixed = fakeSite({ [shop]: { status: 200, html: cleanPage("/shop") } });
    await runSiteAudit(store, { targets: [target("/shop")], now: "2026-12-21T02:00:00.000Z", fetchImpl: fixed.fetchImpl });
    expect(rows.get(shop)?.issues).toEqual([]);
  });

  it("skips pages audited this week, and keeps a page's last result when a fetch fails", async () => {
    const { store, rows } = memoryStore([{ url: shop, in_sitemap: true, status_code: 200, issues: [], attempted_at: NOW }]);
    const { fetchImpl, asked } = fakeSite({ [guide]: { status: 0 } });
    const result = await runSiteAudit(store, { targets: [target("/shop"), target("/guides/neck-pain")], now: "2026-12-09T02:00:00.000Z", fetchImpl });
    expect(asked.map((a) => a.url)).toEqual([guide]);
    expect(result).toMatchObject({ ok: false, audited: 0, failed: 1, error: "connect ECONNREFUSED" });
    expect(rows.get(shop)?.status_code).toBe(200);
    expect(rows.get(guide)).toMatchObject({ error: "connect ECONNREFUSED", attempted_at: "2026-12-09T02:00:00.000Z" });
  });

  it("marks a page taken out of the sitemap, marks it back when it returns, and changes nothing when the sitemap read fails", async () => {
    const { store, rows } = memoryStore([
      { url: shop, in_sitemap: true, status_code: 200, issues: [], attempted_at: NOW },
      { url: guide, in_sitemap: true, status_code: 200, issues: [{ code: "h1_missing", detail: "", since: NOW }], attempted_at: NOW },
    ]);
    const { fetchImpl } = fakeSite({});
    const later = "2026-12-09T02:00:00.000Z";

    await runSiteAudit(store, { targets: [], now: later, fetchImpl });
    expect(rows.get(guide)?.in_sitemap).toBe(true);

    await runSiteAudit(store, { targets: [target("/shop")], now: later, fetchImpl });
    expect(rows.get(guide)?.in_sitemap).toBe(false);
    expect(rows.get(shop)?.in_sitemap).toBe(true);

    await runSiteAudit(store, { targets: [target("/shop"), target("/guides/neck-pain")], now: later, fetchImpl });
    expect(rows.get(guide)?.in_sitemap).toBe(true);
  });
});
