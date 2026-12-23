/**
 * Walks a configurator as a guest, from its first screen to the review step,
 * and prints how long each step change took: from the click to the first idle
 * moment with the next step on screen. It fails when a step does not arrive,
 * when a page error is thrown, or when the answers are not kept.
 *
 * Usage: node scripts/perf/configurator-steps.mjs <origin> <mobile|desktop> <path> [screenshot folder]
 * "mobile" is the slow 4G phone of measure.mjs. Point it at a lab build, never
 * at the live site: it saves a Draft.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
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

const step = () => page.locator("[data-step]").first().getAttribute("data-step");
const shot = async (name) => {
  if (!shots) return;
  await page.waitForTimeout(phone ? 1500 : 900);
  await page.screenshot({ path: `${shots}/${profile}-${name}.png`, fullPage: false });
};
const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const pressTab = async (heading, name) =>
  page.locator("div.space-y-2").filter({ has: page.getByText(heading, { exact: true }) }).last().getByRole("tab", { name, exact: true }).click();
const pressIn = async (heading, index = 0) =>
  page.locator("div.space-y-2").filter({ has: page.getByText(heading, { exact: true }) }).last().locator("button").nth(index).click();

const answers = {
  name: async () => {
    await page.locator("#mp-name").fill("Lab Visitor");
    await page.locator("#mp-email").fill("lab-visitor@example.com");
  },
  age: async () => {
    await pressIn("Age group", 1);
    await pressIn("Gender", 1);
  },
  health: async () => {
    await pressIn("Blood Pressure levels");
    await pressTab("Ear discomfort during side sleep?", "No");
    await pressIn("Bed firmness");
    await pressTab("Acid Reflux?", "No");
    await pressIn("I experience one of the following during/after sleep");
    await pressIn("I'm a");
    await pressTab("Do you use bolsters to sleep?", "No");
  },
  "shoulder-length": () => page.locator('input[inputmode="decimal"]').first().fill("17"),
  "neck-to-back": () => page.locator('input[inputmode="decimal"]').first().fill("3"),
  "head-to-back": () => page.locator('input[inputmode="decimal"]').first().fill("2"),
  "neck-length": () => page.locator('input[inputmode="decimal"]').first().fill("4"),
  height: () => page.locator('input[inputmode="decimal"], input[placeholder^="e.g."]').first().fill("67"),
  "sleep-position": () => page.getByRole("button", { name: /Side sleeper/ }).click(),
};

const t0 = Date.now();
await page.goto(origin + path, { waitUntil: "load" });
await page.waitForTimeout(phone ? 4000 : 1500);
await page.locator("[data-visit-notice]").getByRole("button", { name: "Got it" }).click({ timeout: 5000 }).catch(() => {});
const seen = [];
for (;;) {
  const at = await step();
  seen.push(at);
  if (at === "preview") break;
  await answers[at]?.();
  await shot(at);
  const next =
    at === "welcome"
      ? button("Get Started")
      : page.getByRole("button", { name: /^(Continue|Skip|Get Recommendation|See|Finish|Next|Complete|Preview|Customise)/ }).filter({ visible: true }).last();
  await next.click({ timeout: 20000 }).catch(async (e) => {
    const names = await page.getByRole("button").filter({ visible: true }).allInnerTexts();
    throw new Error(`stuck on ${at}; buttons: ${JSON.stringify(names)}; ${e.message.slice(0, 120)}`);
  });
  await page.waitForFunction((was) => document.querySelector("[data-step]")?.getAttribute("data-step") !== was, at, { timeout: 60000 });
  await page.waitForTimeout(phone ? 1200 : 700);
}
await page.waitForLoadState("networkidle").catch(() => {});
await shot("preview");
const text = await page.locator("body").innerText();
const timings = await page.evaluate(() => window.__steps);
console.log(`${path} ${profile}: ${seen.join(" > ")}`);
console.log(timings.map((t) => `  ${t.step.padEnd(16)} ${t.ms} ms`).join("\n"));
const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("mp_hold_cancel")));
const ok = errors.length === 0 && /Your Custom M(pillow|bolster)|Customise|Review/i.test(text) && kept.length === 1;
console.log(`  review step reached, Draft kept on device: ${kept.join(", ") || "NO"}; page errors: ${errors.length ? errors.join(" | ") : "none"}; ${Date.now() - t0} ms in all`);
await browser.close();
process.exit(ok ? 0 : 1);
