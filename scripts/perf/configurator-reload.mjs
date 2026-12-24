/**
 * Times a reload on the review step on the slow 4G phone of measure.mjs: from
 * navigation to the review step on screen. Rounds alternate between the
 * origins. "cached" is a plain reload; "empty" has the browser cache cleared
 * and the device's saved choices kept. Exits 1 when the build's median is later
 * than the baseline's by more than 10% and by more than 150 ms.
 *
 * Usage: node scripts/perf/configurator-reload.mjs <rounds> <baseline> <its stand-in database> <build> <its stand-in database>
 * ONLY names one path. It saves Drafts, so it refuses an app that does not run on its database.
 */
import { createRequire } from "node:module";
import { dismissNotice, walk } from "./configurator-walk.mjs";
import { mustRunOnStandIn } from "./stand-in.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const LATER_BY = 0.1;
const LATER_BY_MS = 150;
const [rounds, baseline, baselineDatabase, build, buildDatabase] = process.argv.slice(2);
const origins = [baseline, build];
await mustRunOnStandIn(baseline, baselineDatabase);
await mustRunOnStandIn(build, buildDatabase);
let late = 0;
const browser = await chromium.launch();
const median = (all) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)];

for (const path of process.env.ONLY ? [process.env.ONLY] : ["/en-sg/mp-config", "/en-sg/mbolster-config"]) {
  const visitors = [];
  for (const origin of origins) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      const seen = new MutationObserver(() => {
        if (document.querySelector("[data-step]")?.getAttribute("data-step") !== "preview") return;
        seen.disconnect();
        requestAnimationFrame(() => (window.__reviewAt = performance.now()));
      });
      seen.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-step"] });
    });
    await page.goto(origin + path, { waitUntil: "networkidle" });
    await dismissNotice(page);
    await walk(page);
    await page.waitForTimeout(3000);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    visitors.push({ origin, page, cdp, cached: [], empty: [] });
  }
  for (let round = 0; round < Number(rounds); round += 1) {
    for (const visitor of round % 2 ? [...visitors].reverse() : visitors) {
      for (const kind of ["cached", "empty"]) {
        if (kind === "empty") await visitor.cdp.send("Network.clearBrowserCache");
        await visitor.page.reload({ waitUntil: "load" });
        const at = await visitor.page.waitForFunction(() => window.__reviewAt, null, { timeout: 60000 });
        visitor[kind].push(Math.round(await at.jsonValue()));
        await visitor.page.waitForTimeout(2500);
      }
    }
  }
  for (const { origin, cached, empty } of visitors) {
    console.log(`${path} ${origin}: cached ${median(cached)} ms (${cached.join(" ")}); empty cache ${median(empty)} ms (${empty.join(" ")})`);
  }
  for (const kind of ["cached", "empty"]) {
    const [was, is] = visitors.map((v) => median(v[kind]));
    const tooLate = is - was > Math.max(LATER_BY_MS, was * LATER_BY);
    if (tooLate) late += 1;
    console.log(`${tooLate ? "FAIL" : "ok  "}  ${path} ${kind}: ${is - was} ms against the baseline`);
  }
}
await browser.close();
process.exit(late ? 1 : 0);
