#!/usr/bin/env node
// Proves the URL foundation on a running host (PRD-seo-post-launch, SEO-V01).
//
//   node scripts/seo/verify.mjs https://www.mpillow.com --hosts
//   node scripts/seo/verify.mjs http://localhost:3100 --out docs/seo/reports/verify-preview.md
//
// Checks, with GET requests only:
//   1. every row of data/seo/legacy-redirects.csv answers its status in one hop,
//      at the page the row names, and that page answers 200;
//   2. the old /en-US and /zh-CN prefixes, in any letter case, 301 in one hop;
//   3. with --hosts, the four host and protocol variants of mpillow.com reach the
//      home page (two hops where Vercel upgrades http, one otherwise);
//   4. unknown addresses answer 404;
//   5. every sitemap URL answers 200, is indexable, names itself as canonical, has
//      the right lang, one h1, no doubled brand in its title, JSON-LD that parses,
//      and is allowed by robots.txt;
//   6. no page in the sitemap links to an address on this site that redirects or 404s.
// With --dev (a dev server on the preview's sample data) a redirect may land on a
// post or product the sample data lacks, and the h1 count is skipped: next dev
// leaves some pages' content to the browser, a production build does not.
// Writes a Markdown report (--out, default docs/seo/reports/verify-<date>.md) and
// exits 1 if any check fails. Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const args = process.argv.slice(2);
const base = args.find((a) => /^https?:\/\//.test(a))?.replace(/\/$/, "");
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
if (!base) {
  console.error("Usage: node scripts/seo/verify.mjs <https://host> [--hosts] [--dev] [--canonical <origin>] [--out report.md]");
  process.exit(2);
}
const OURS = /(^|\.)mpillow\.com$/;
const canonical = (option("--canonical") ?? (OURS.test(new URL(base).hostname) ? "https://www.mpillow.com" : base)).replace(/\/$/, "");
const out = option("--out") ?? `docs/seo/reports/verify-${new Date().toISOString().slice(0, 10)}.md`;
const dev = args.includes("--dev");
const sampleGap = (url, status) => dev && status === 404 && /\/(blog|shop)\/[^/]+$/.test(new URL(url).pathname);
const UA = "mp-seo-verify/1.0";
const PERMANENT = new Set([301, 308]);
const HOME = "/en-sg";
const LANG = { "en-sg": "en-SG", "zh-sg": "zh-SG" };

function parseCsv(text) {
  const rows = [];
  for (const line of text.trim().split("\n")) {
    const cells = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted && c === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = !quoted;
      else if (c === "," && !quoted) {
        cells.push(cell);
        cell = "";
      } else cell += c;
    }
    rows.push([...cells, cell]);
  }
  return rows;
}

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { redirect: "manual", headers: { "user-agent": UA } });
      const body = await res.text();
      if (res.headers.get("x-vercel-mitigated")) throw new Error(`Vercel challenged the request to ${url}; run from an allowed network`);
      return { status: res.status, location: res.headers.get("location") ? new URL(res.headers.get("location"), url).href : null, headers: res.headers, body };
    } catch (error) {
      if (attempt >= 3) return { status: 0, location: null, headers: new Headers(), body: "", error: String(error.message ?? error) };
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

async function pool(items, worker, size = 4) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await worker(items[i]);
      }
    }),
  );
  return results;
}

const cache = new Map();
const page = (url) => {
  if (!cache.has(url)) cache.set(url, get(url));
  return cache.get(url);
};
const onBase = (url) => url.replace(canonical, base);
const sections = [];
function section(title, checked, failures, notes = []) {
  sections.push({ title, checked, failures, notes });
  console.log(`${failures.length ? "FAIL" : "ok  "} ${title}: ${checked - failures.length}/${checked}`);
}

const [, ...csv] = parseCsv(readFileSync(new URL("../../data/seo/legacy-redirects.csv", import.meta.url), "utf8"));
{
  const results = await pool(csv, async ([old, to, status]) => {
    const want = Number(status);
    const res = await get(base + old);
    const problems = [];
    const permanent = PERMANENT.has(want) ? PERMANENT.has(res.status) : res.status === want;
    if (!permanent) problems.push(`status ${res.status || res.error}, expected ${want}`);
    if (to) {
      const expected = new URL(to, canonical);
      const got = res.location ? new URL(res.location) : null;
      if (!got || got.origin + got.pathname !== expected.origin + expected.pathname) problems.push(`goes to ${res.location}, expected ${expected.href}`);
      for (const [key, value] of expected.searchParams) if (got?.searchParams.get(key) !== value) problems.push(`lost ?${key}=${value}`);
      if (want !== 302) {
        const landed = await page(onBase(expected.origin + expected.pathname + expected.search));
        if (landed.status !== 200 && !sampleGap(expected.href, landed.status)) problems.push(`lands on ${landed.status}${landed.location ? ` → ${landed.location}` : ""}, a second hop`);
      }
    }
    return problems.length ? `\`${old}\`: ${problems.join("; ")}` : null;
  });
  section("Legacy redirects (data/seo/legacy-redirects.csv)", csv.length, results.filter(Boolean));
}

{
  const cases = [
    ["/", HOME],
    ["/en-US", HOME],
    ["/en-us", HOME],
    ["/EN-US/shop", "/en-sg/shop"],
    ["/en-SG/blog", "/en-sg/blog"],
    ["/en-US/mp-config?utm_source=verify", "/en-sg/mp-config?utm_source=verify"],
    ["/zh-CN", "/zh-sg"],
    ["/zh-cn/shop", "/zh-sg/shop"],
    ["/shop", "/en-sg/shop"],
    ["/products/linen-case?variant=123&utm_source=verify", "/en-sg/shop/natural-white-linen-pillow-case?utm_source=verify"],
  ];
  const results = await pool(cases, async ([from, to]) => {
    const res = await get(base + from);
    const problems = [];
    if (!PERMANENT.has(res.status)) problems.push(`status ${res.status || res.error}, expected 301 or 308`);
    if (res.location !== canonical + to) problems.push(`goes to ${res.location}, expected ${canonical + to}`);
    const landed = await page(base + to);
    if (landed.status !== 200 && !sampleGap(base + to, landed.status)) problems.push(`lands on ${landed.status}`);
    return problems.length ? `\`${from}\`: ${problems.join("; ")}` : null;
  });
  section("Old prefixes and addresses with no language: one permanent hop", cases.length, results.filter(Boolean));
}

if (args.includes("--hosts")) {
  const variants = [
    ["http://mpillow.com/", 2],
    ["https://mpillow.com/", 1],
    ["http://www.mpillow.com/", 2],
    ["https://www.mpillow.com/", 1],
    ["https://custom.mpillow.com/", 1],
    ["https://work.mpillow.com/", 1],
  ];
  const failures = [];
  for (const [start, maxHops] of variants) {
    const hops = [];
    let url = start;
    let res = await get(url);
    while (res.location && hops.length < 6) {
      hops.push(`${res.status} → ${res.location}`);
      if (!PERMANENT.has(res.status)) failures.push(`\`${start}\`: hop ${hops.length} is ${res.status}, not permanent`);
      url = res.location;
      res = await get(url);
    }
    if (url !== `https://www.mpillow.com${HOME}` || res.status !== 200) failures.push(`\`${start}\`: ends at ${url} (${res.status || res.error}), expected https://www.mpillow.com${HOME} (200)`);
    if (hops.length > maxHops) failures.push(`\`${start}\`: ${hops.length} hops (${hops.join(", ")}), at most ${maxHops}`);
  }
  section("Host and protocol variants reach the home page", variants.length, failures);
}

{
  const unknown = ["/this-page-does-not-exist-123", "/random-xyz", "/xx-YY/shop", "/en-sg/this-page-does-not-exist-123", "/en-sg/shop/not-a-product", "/en-sg/blog/not-a-post", "/products/not-a-product", "/pages/not-a-page", "/apps/not-an-app"];
  const results = await pool(unknown, async (path) => {
    const res = await get(base + path);
    return res.status === 404 ? null : `\`${path}\`: ${res.status || res.error}${res.location ? ` → ${res.location}` : ""}, expected 404`;
  });
  section("Unknown addresses answer 404", unknown.length, results.filter(Boolean));
}

const robots = await get(`${base}/robots.txt`);
const disallow = [...robots.body.matchAll(/^Disallow:\s*(\S+)/gim)].map((m) => new RegExp(`^${m[1].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}`));
const blocked = (url) => {
  const u = new URL(url);
  return disallow.some((rule) => rule.test(u.pathname + u.search));
};
{
  const failures = [];
  if (robots.status !== 200) failures.push(`/robots.txt answers ${robots.status}`);
  if (!new RegExp(`^Sitemap:\\s*${canonical}/sitemap\\.xml\\s*$`, "im").test(robots.body)) failures.push(`no "Sitemap: ${canonical}/sitemap.xml" line`);
  for (const must of ["/_next/static/chunk.js", "/_next/image?url=x", "/en-sg/mp-basic", "/en-sg/mp-config", "/en-sg/appointments?type=readjustment"]) {
    if (blocked(base + must)) failures.push(`blocks ${must}`);
  }
  for (const must of ["/api/x", "/en-sg/settings/orders", "/en-sg/shop/checkout", "/en-sg/shop/cart", "/en-sg/account"]) {
    if (!blocked(base + must)) failures.push(`does not block ${must}`);
  }
  section("robots.txt", 11, failures);
}

const sitemap = await get(`${base}/sitemap.xml`);
const sitemapUrls = [...new Set([...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replaceAll("&amp;", "&")))];
const attr = (tag, name) => tag.match(new RegExp(`${name}="([^"]*)"`, "i"))?.[1]?.replaceAll("&amp;", "&") ?? null;
const links = new Map();
{
  const failures = [];
  if (sitemap.status !== 200 || sitemapUrls.length === 0) failures.push(`/sitemap.xml answers ${sitemap.status} with ${sitemapUrls.length} URLs`);
  const results = await pool(sitemapUrls, async (url) => {
    const problems = [];
    if (!url.startsWith(`${canonical}/`)) problems.push(`is not on ${canonical}`);
    if (/\/(en-US|zh-CN)(\/|$)/.test(url)) problems.push("uses an old prefix");
    if (blocked(url)) problems.push("is disallowed by robots.txt");
    const res = await page(onBase(url));
    if (res.status !== 200) return `\`${url}\`: answers ${res.status || res.error}${res.location ? ` → ${res.location}` : ""}`;
    const html = res.body;
    const robotsMeta = attr(html.match(/<meta[^>]+name="robots"[^>]*>/i)?.[0] ?? "", "content") ?? "";
    if (/noindex/i.test(robotsMeta) || /noindex/i.test(res.headers.get("x-robots-tag") ?? "")) problems.push("is noindex");
    const canon = attr(html.match(/<link[^>]+rel="canonical"[^>]*>/i)?.[0] ?? "", "href");
    if (canon !== url) problems.push(`canonical is ${canon}`);
    const lang = attr(html.match(/<html[^>]*>/i)?.[0] ?? "", "lang");
    const wantLang = LANG[new URL(url).pathname.split("/")[1]];
    if (lang !== wantLang) problems.push(`lang is ${lang}, expected ${wantLang}`);
    const title = (html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? "").replaceAll("&amp;", "&");
    if (!title) problems.push("has no title");
    if (title.split(" | ").filter((part) => /^Mpillow\b/.test(part)).length > 1) problems.push(`title names the brand twice: "${title}"`);
    const h1 = (html.match(/<h1[\s>]/gi) ?? []).length;
    if (h1 !== 1 && !dev) problems.push(`${h1} h1 elements`);
    for (const [, json] of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        JSON.parse(json);
      } catch {
        problems.push("JSON-LD does not parse");
      }
    }
    for (const [, href] of html.matchAll(/<a\s[^>]*href="([^"#]+)[^"]*"/gi)) {
      const target = new URL(href.replaceAll("&amp;", "&"), url);
      if (target.origin !== canonical && target.origin !== base) continue;
      const key = canonical + target.pathname + target.search;
      if (!links.has(key)) links.set(key, new Set());
      links.get(key).add(url);
    }
    return problems.length ? `\`${url}\`: ${problems.join("; ")}` : null;
  });
  section("Sitemap pages: 200, indexable, self-canonical, lang, title, one h1, JSON-LD", sitemapUrls.length, [...failures, ...results.filter(Boolean)]);
}

{
  const targets = [...links.keys()];
  const results = await pool(targets, async (url) => {
    const res = await page(onBase(url));
    if (res.status === 200 || sampleGap(url, res.status)) return null;
    if (blocked(url) && res.status < 400) return null;
    const from = [...links.get(url)].slice(0, 2).join(", ");
    return `\`${url}\`: ${res.status || res.error}${res.location ? ` → ${res.location}` : ""}, linked from ${from}`;
  });
  const few = sitemapUrls.filter((url) => (links.get(url)?.size ?? 0) < 3).map((url) => `\`${url}\` has ${links.get(url)?.size ?? 0} pages linking to it`);
  section("Internal links from sitemap pages: none to a redirect or a 404", targets.length, results.filter(Boolean), few);
}

const failed = sections.reduce((n, s) => n + s.failures.length, 0);
const report = [
  `# SEO verify: ${base}`,
  "",
  `Run ${new Date().toISOString()} by \`scripts/seo/verify.mjs\`. Canonical origin ${canonical}. **${failed ? `${failed} failed` : "All checks pass"}.**`,
  "",
  "| Check | Checked | Failed |",
  "|---|---|---|",
  ...sections.map((s) => `| ${s.title} | ${s.checked} | ${s.failures.length} |`),
  "",
  ...sections.flatMap((s) => [
    ...(s.failures.length ? [`## Failed: ${s.title}`, "", ...s.failures.map((f) => `- ${f}`), ""] : []),
    ...(s.notes.length ? [`## Note: fewer than 3 pages link here`, "", ...s.notes.map((f) => `- ${f}`), ""] : []),
  ]),
].join("\n");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, report);
console.log(`${failed ? `${failed} failed` : "All checks pass"}. Report: ${out}`);
process.exit(failed ? 1 : 0);
