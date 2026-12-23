/**
 * Walks a configurator as a guest, from its first screen to the review step,
 * and prints how long each step change took: from the click to the first idle
 * moment with the next step on screen. It fails when a step does not arrive,
 * when a page error is thrown, or when the answers are not kept.
 *
 * Usage: node scripts/perf/configurator-steps.mjs <origin> <mobile|desktop> <path> [screenshot folder]
 * PAUSE sets the ms spent reading each step before it is answered.
 * "mobile" is the slow 4G phone of measure.mjs. Point it at a lab build, never
 * at the live site: it saves a Draft.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dismissNotice, walk } from "./configurator-walk.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const [origin, profile = "mobile", path = "/en-sg/mp-config", shots] = process.argv.slice(2);
const phone = profile === "mobile";
if (shots) mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext(
  phone
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 } },
);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const cdp = await ctx.newCDPSession(page);
await cdp.send("Network.enable");
if (phone) {
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}
await page.addInitScript(() => {
  const stepNow = () => document.querySelector("[data-step]")?.getAttribute("data-step") ?? null;
  window.__steps = [];
  let from = null;
  addEventListener("click", () => (from = { at: performance.now(), step: stepNow() }), true);
  let last = null;
  new MutationObserver(() => {
    const step = stepNow();
    if (!step || step === last) return;
    if (last !== null && from) {
      const { at } = from;
      requestAnimationFrame(() =>
        requestIdleCallback(() => window.__steps.push({ step, ms: Math.round(performance.now() - at) })),
      );
    }
    last = step;
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-step"] });
});

const shot = async (name) => {
  if (!shots) return;
  await page.waitForTimeout(phone ? 1500 : 900);
  await page.screenshot({ path: `${shots}/${profile}-${name}.png`, animations: "disabled" });
};

const t0 = Date.now();
await page.goto(origin + path, { waitUntil: "load" });
await page.waitForTimeout(phone ? 4000 : 1500);
await dismissNotice(page);
const seen = await walk(page, { pause: Number(process.env.PAUSE) || (phone ? 1200 : 700), onStep: shot });
await page.waitForLoadState("networkidle").catch(() => {});
await shot("preview");
const text = await page.locator("body").innerText();
await page.waitForFunction((count) => window.__steps.length >= count, seen.length - 1, { timeout: 30000 });
const timings = await page.evaluate(() => window.__steps);
console.log(`${path} ${profile}: ${seen.join(" > ")}`);
console.log(timings.map((t) => `  ${t.step.padEnd(16)} ${t.ms} ms`).join("\n"));
const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("mp_hold_cancel")));
const ok = errors.length === 0 && /Your Custom M(pillow|bolster)|Customise|Review/i.test(text) && kept.length === 1;
console.log(`  review step reached, Draft kept on device: ${kept.join(", ") || "NO"}; page errors: ${errors.length ? errors.join(" | ") : "none"}; ${Date.now() - t0} ms in all`);
await browser.close();
process.exit(ok ? 0 : 1);
