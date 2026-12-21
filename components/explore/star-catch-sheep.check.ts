import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Browser, Page } from "playwright";

const URL = process.env.EXPLORE_URL ?? "http://localhost:3100/en-sg/explore";
const { chromium } = createRequire(path.resolve("package.json"))("playwright") as typeof import("playwright");

export async function runLive(steps: ((browser: Browser) => Promise<void>)[]) {
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  try {
    for (const step of steps) await step(browser);
  } finally {
    await browser.close();
  }
}
export const C = { x: 0.45, z: 0.8 };
export const D = { x: 1.7, z: 0.35 };
export const F = { x: -1.15, z: 0.2 };

type Point = { x: number; y: number };
type Box = { top: number; bottom: number; left: number; right: number; hit: Point & { r: number } };
export type Hook = {
  sheep: { state: string; root: { position: { x: number; z: number } }; place(x: number, z: number, yaw?: number): void; setState(s: string): void };
  body(): Point;
  flowers(): (Point | null)[];
  measure(): Box;
  drawCalls(): { withSheep: number; without: number };
  time(): number;
  showSheep(on: boolean): void;
};
type Seen = { state: string; x: number; z: number; screen: Point; t: number };
type Opts = { still?: boolean; touch?: boolean; viewport?: { width: number; height: number } };


export async function open(browser: Browser, query: string, opts: Opts = {}) {
  const page = await browser.newPage({
    viewport: opts.viewport ?? { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    hasTouch: !!opts.touch,
    reducedMotion: opts.still ? "reduce" : "no-preference",
  });
  await page.goto(`${URL}?launched=1&rain=0&${query}`, { waitUntil: "load" });
  await page.waitForSelector('main[data-scene="on"] canvas', { timeout: 90_000 });
  await page.waitForFunction(() => Boolean((window as unknown as { __starCatch?: Hook }).__starCatch));
  const ok = page.getByRole("button", { name: "Got it" });
  if (await ok.count()) await ok.first().click();
  await page.waitForTimeout(1500);
  return page;
}

export const hook = <T>(page: Page, fn: (h: Hook) => T) => page.evaluate(`(${fn.toString()})(window.__starCatch)`) as Promise<T>;
export const seen = (page: Page) =>
  hook(page, (h): Seen => ({ state: h.sheep.state, x: h.sheep.root.position.x, z: h.sheep.root.position.z, screen: h.body(), t: h.time() }));
export const place = async (page: Page, at: { x: number; z: number }, yaw: number) => {
  await page.evaluate(
    ({ x, z, yaw }) => {
      const h = (window as unknown as { __starCatch: Hook }).__starCatch;
      h.sheep.setState("idle");
      h.sheep.place(x, z, yaw);
      h.showSheep(true);
    },
    { ...at, yaw },
  );
  await page.waitForTimeout(400);
};
export const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
export const cursor = (page: Page) => page.evaluate(() => /cursor:\s*pointer/.test(document.querySelector("main canvas")!.getAttribute("style") ?? ""));
export const atC = (s: Seen) => Math.hypot(s.x - C.x, s.z - C.z) < 0.04;

export async function follow(page: Page, label: string) {
  const start = await seen(page);
  const states = new Set<string>();
  let moved = 0;
  let last = start;
  const t0 = Date.now();
  while (last.t - start.t < 6 && Date.now() - t0 < 60_000) {
    last = await seen(page);
    states.add(last.state);
    moved = Math.max(moved, Math.hypot(last.screen.x - start.screen.x, last.screen.y - start.screen.y));
    if (atC(last) && last.state === "idle" && states.has("noticed")) break;
    await page.waitForTimeout(50);
  }
  const took = last.t - start.t;
  const wall = Date.now() - t0;
  assert.ok(states.has("noticed"), `${label}: the sheep hopped (states seen: ${[...states].join(", ")})`);
  assert.ok(atC(last) && took <= 6, `${label}: the sheep ended at C within 6 s of scene time (at ${last.x.toFixed(2)}, ${last.z.toFixed(2)} after ${took.toFixed(2)} s)`);
  assert.equal(last.state, "idle", `${label}: the sheep stands facing the viewer at C`);
  assert.ok(moved > 40, `${label}: the sheep moved on screen (${moved.toFixed(0)} px)`);
  console.log(`ok   ${label}: hopped, moved ${moved.toFixed(0)} px on screen, at C and idle after ${took.toFixed(2)} s of scene time (${(wall / 1000).toFixed(1)} s of wall time in this browser) (${[...states].join(" > ")})`);
}

async function tap(browser: Browser) {
  const page = await open(browser, "hour=22");
  await place(page, D, -1);
  const before = await seen(page);
  await page.mouse.move(before.screen.x, before.screen.y);
  await frames(page);
  assert.ok(await cursor(page), "the pointer cursor shows over the sheep");
  await page.mouse.click(before.screen.x, before.screen.y);
  await follow(page, "click on the sheep");
  await frames(page);
  assert.equal(await cursor(page), false, "with the mouse still where the sheep was, the cursor is no longer a pointer once the sheep has trotted away");
  console.log("ok   the cursor clears under a still mouse once the sheep has gone");
  await page.waitForSelector("[data-star-catch-card]", { timeout: 10_000 });
  await page.waitForTimeout(5000);
  assert.equal((await seen(page)).state, "idle", "while the card is open the sheep holds at the centre, facing the viewer");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-star-catch-card]"), null, { timeout: 5000 });
  await page.waitForTimeout(500);
  assert.equal((await seen(page)).state, "graze", "once the card is closed it wanders again, grazing first");
  console.log("ok   the sheep holds at the centre while the card is open, and wanders again when it closes");
  const words = await page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement!;
      if (el.closest(".sr-only") || el.closest("script,style")) continue;
      if (/sheep|game|star catch|stardust/i.test(walk.currentNode.textContent ?? "")) out.push(walk.currentNode.textContent!.trim());
    }
    return out;
  });
  assert.deepEqual(words, [], "nothing visible on the page says there is a sheep or a game");
  await page.close();
}

async function flower(browser: Browser) {
  const page = await open(browser, "hour=22&bloom=3");
  const spot = await page.evaluate(async () => {
    const h = (window as unknown as { __starCatch: Hook }).__starCatch;
    for (let i = 0; i < 100; i += 1) {
      const f = h.flowers().find((p) => p);
      if (f) return f;
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  });
  assert.ok(spot, "a flower grew");
  await page.mouse.click(spot.x, spot.y);
  const dialog = page.getByRole("dialog");
  const float = page.getByRole("status").filter({ hasText: "A flower for you" });
  await Promise.race([dialog.waitFor({ timeout: 8000 }), float.waitFor({ timeout: 8000 })]);
  const how = (await dialog.count()) ? `dialog "${(await dialog.first().innerText()).split("\n")[0]}"` : "the float";
  assert.notEqual((await seen(page)).state, "noticed", "a flower click does not reach the sheep");
  console.log(`ok   flower: a click on a flower still picks it and opens ${how}`);
  await page.close();
}

async function keyboard(browser: Browser) {
  const page = await open(browser, "hour=22");
  await place(page, { x: -0.8, z: -0.75 }, 1);
  let label = "";
  for (let i = 0; i < 30 && label !== "Say hello to the sheep"; i += 1) {
    await page.keyboard.press("Tab");
    label = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText?.trim() ?? "");
  }
  assert.equal(label, "Say hello to the sheep", "the hidden button is reachable by Tab");
  const box = await page.evaluate(() => {
    const r = document.activeElement!.getBoundingClientRect();
    return { w: r.width, h: r.height };
  });
  assert.ok(box.w > 20 && box.h >= 16, `the button shows once focused (${JSON.stringify(box)})`);
  await page.keyboard.press("Enter");
  await follow(page, "Enter on Say hello to the sheep");
  await page.close();
}

async function drawCalls(browser: Browser) {
  const page = await open(browser, "hour=22");
  const { withSheep, without } = await hook(page, (h) => h.drawCalls());
  assert.equal(withSheep - without, 11, `the sheep costs 11 draw calls (${withSheep} with it, ${without} without)`);
  console.log(`ok   draw calls: ${withSheep} with the sheep, ${without} without: the sheep is ${withSheep - without}`);
  await page.close();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runLive([tap, flower, keyboard, drawCalls]).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
