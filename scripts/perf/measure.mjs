/**
 * Lab page-load measurement: cold cache, one fresh browser context per run,
 * median of the runs. "mobile" is a phone on slow 4G (150 ms round trip,
 * 1.6 Mbps down) with a 4x slower CPU; "desktop" is unthrottled.
 *
 * Usage: node scripts/perf/measure.mjs <origin> <mobile|desktop> <runs> <path>...
 * Point it at a production build (`next build` then `next start`), never at
 * the live site: its firewall refuses a test browser after a few dozen loads.
 */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const [origin, profile = "mobile", runsArg = "3", ...paths] = process.argv.slice(2);
const runs = Number(runsArg);
const median = (xs) => {
  const s = xs.filter((x) => x != null).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

const browser = await chromium.launch();
const out = [];
for (const p of paths) {
  const samples = [];
  for (let i = 0; i < runs; i++) {
    const ctx = await browser.newContext(
      profile === "mobile"
        ? {
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 3,
            isMobile: true,
            hasTouch: true,
            userAgent:
              "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
          }
        : { viewport: { width: 1440, height: 900 } },
    );
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    if (profile === "mobile") {
      // Lighthouse "slow 4G" style: 150 ms RTT, 1.6 Mbps down, 750 kbps up, 4x CPU.
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 150,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
      });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    const reqs = new Map();
    cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, { type: e.type, url: e.response.url, bytes: 0 }));
    cdp.on("Network.loadingFinished", (e) => {
      const r = reqs.get(e.requestId);
      if (r) r.bytes = e.encodedDataLength;
    });
    await page.addInitScript(() => {
      window.__m = { lcp: null, cls: 0, tbt: 0, fcp: null };
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__m.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__m.tbt += Math.max(0, e.duration - 50);
      }).observe({ type: "longtask", buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__m.fcp = e.startTime;
      }).observe({ type: "paint", buffered: true });
    });
    const t0 = Date.now();
    let status = 0;
    try {
      const res = await page.goto(origin + p, { waitUntil: "load", timeout: 90000 });
      status = res?.status() ?? 0;
      await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(1500);
    } catch (e) {
      console.error("nav failed", p, String(e).slice(0, 200));
    }
    const m = await page
      .evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        return {
          ...window.__m,
          ttfb: nav?.responseStart,
          dcl: nav?.domContentLoadedEventEnd,
          load: nav?.loadEventEnd,
          htmlBytes: nav?.transferSize,
        };
      })
      .catch(() => ({}));
    const all = [...reqs.values()];
    const sum = (t) => all.filter((r) => (t ? r.type === t : true)).reduce((a, r) => a + r.bytes, 0);
    samples.push({
      status,
      ...m,
      wall: Date.now() - t0,
      requests: all.length,
      totalKB: sum() / 1024,
      jsKB: sum("Script") / 1024,
      cssKB: sum("Stylesheet") / 1024,
      imgKB: sum("Image") / 1024,
      fontKB: sum("Font") / 1024,
      thirdParty: all.filter((r) => !r.url.startsWith(origin) && !r.url.startsWith("data:")).length,
    });
    await ctx.close();
  }
  const keys = ["ttfb", "fcp", "lcp", "dcl", "load", "tbt", "cls", "requests", "totalKB", "jsKB", "cssKB", "imgKB", "fontKB", "thirdParty"];
  const row = { path: p, status: samples[0]?.status };
  for (const k of keys) {
    const v = median(samples.map((s) => s[k]));
    row[k] = v == null ? null : k === "cls" ? Number(v.toFixed(3)) : Math.round(v);
  }
  out.push(row);
  console.error(JSON.stringify(row));
}
await browser.close();
console.log(JSON.stringify({ origin, profile, runs, rows: out }, null, 1));
