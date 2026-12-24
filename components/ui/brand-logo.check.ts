import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import sharp from "sharp";
import type { Browser, Locator } from "playwright";

import { LOGO_SRC } from "@/lib/brand-logo";

const URL_UNDER_TEST = process.env.LOGO_URL ?? "http://localhost:3000/en-sg/faq";
const DENSITIES = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.625, 2.75, 3, 3.5];
const VIEWPORTS = [390, 1440];
const LOGOS = [
  { name: "header", selector: "header[data-slot=home-header-expanded] img", scrolled: false },
  { name: "scrolled pill", selector: "div.fixed a[aria-label='Mpillow home'] img", scrolled: true },
  { name: "footer", selector: "footer a[aria-label='Mpillow home'] img", scrolled: true },
];
const MEASURING_NOISE = 0.1;
const { chromium } = createRequire(path.resolve("package.json"))("playwright") as typeof import("playwright");

type Grey = { data: Buffer; width: number; height: number };

async function shot(logo: Locator): Promise<Grey> {
  const { data, info } = await sharp(await logo.screenshot())
    .greyscale()
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function shift(a: Grey, b: Grey) {
  assert.deepEqual([b.width, b.height], [a.width, a.height], "the logo's box changed size");
  const at = (g: Grey, x: number, y: number) => g.data[y * g.width + x]!;
  let [xx, xy, yy, xt, yt] = [0, 0, 0, 0, 0];
  for (let y = 1; y < a.height - 1; y += 1) {
    for (let x = 1; x < a.width - 1; x += 1) {
      const gx = (at(a, x + 1, y) - at(a, x - 1, y) + at(b, x + 1, y) - at(b, x - 1, y)) / 4;
      const gy = (at(a, x, y + 1) - at(a, x, y - 1) + at(b, x, y + 1) - at(b, x, y - 1)) / 4;
      const t = at(b, x, y) - at(a, x, y);
      xx += gx * gx;
      xy += gx * gy;
      yy += gy * gy;
      xt += gx * t;
      yt += gy * t;
    }
  }
  const det = xx * yy - xy * xy;
  assert.ok(det > 0, "the logo was not drawn");
  return { x: -(yy * xt - xy * yt) / det, y: -(xx * yt - xy * xt) / det };
}

const fileWidth = (logo: Locator) =>
  logo.evaluate(async (img: HTMLImageElement) => (await createImageBitmap(await (await fetch(img.currentSrc)).blob())).width);

const showOriginal = (logo: Locator) =>
  logo.evaluate(async (img: HTMLImageElement, src) => {
    img.srcset = "";
    img.src = src;
    await img.decode();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, LOGO_SRC);

async function check(browser: Browser, width: number, density: number, original: number) {
  const problems: string[] = [];
  const context = await browser.newContext({ viewport: { width, height: 700 }, deviceScaleFactor: density, colorScheme: "light", reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(URL_UNDER_TEST, { waitUntil: "networkidle" });
  const seen: string[] = [];
  for (const { name, selector, scrolled } of LOGOS) {
    const where = `${name} at ${width}px, ${density}x`;
    if (scrolled) await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    const logo = page.locator(selector).first();
    await logo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const box = (await logo.boundingBox())!;
    const file = await fileWidth(logo);
    const need = Math.min(box.width * density, original);
    if (file < need) problems.push(`${where}: got a ${file}px file, needs ${need}px`);
    const mine = await shot(logo);
    await showOriginal(logo);
    const moved = shift(await shot(logo), mine);
    if (Math.max(Math.abs(moved.x), Math.abs(moved.y)) > MEASURING_NOISE)
      problems.push(`${where}: the ${file}px file sits ${moved.x.toFixed(2)}, ${moved.y.toFixed(2)} device px from the original`);
    seen.push(`${name} ${need}/${file} (${moved.x.toFixed(2)}, ${moved.y.toFixed(2)})`);
  }
  await context.close();
  console.log(`${problems.length ? "FAIL" : "ok  "} ${width}px ${density}x  needs/file (shift): ${seen.join("  ")}`);
  return problems;
}

async function main() {
  const original = (await sharp(path.join("public", LOGO_SRC)).metadata()).width!;
  const browser = await chromium.launch();
  const problems: string[] = [];
  try {
    for (const width of VIEWPORTS) for (const density of DENSITIES) problems.push(...(await check(browser, width, density, original)));
  } finally {
    await browser.close();
  }
  assert.deepEqual(problems, []);
  console.log("brand-logo.check.ts: ok");
}

void main();
