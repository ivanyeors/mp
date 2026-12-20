import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import type { Browser, Page } from "playwright";

const URL = process.env.EXPLORE_URL ?? "http://localhost:3100/en-sg/explore";
const { chromium } = createRequire(path.resolve("package.json"))("playwright") as typeof import("playwright");
const C = { x: 0.45, z: 0.8 };

type Point = { x: number; y: number };
type Hook = {
  sheep: { state: string; root: { position: { x: number; z: number } }; place(x: number, z: number, yaw?: number): void };
  body(): Point;
  anchor(): Point & { woolR: number };
  flowers(): (Point | null)[];
  calls(): number;
  time(): number;
  showSheep(on: boolean): void;
};
type Seen = { state: string; x: number; z: number; screen: Point; t: number };

let browser: Browser;

async function open(query: string, opts: { still?: boolean } = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: opts.still ? "reduce" : "no-preference" });
  await page.goto(`${URL}?launched=1&rain=0&${query}`, { waitUntil: "load" });
  await page.waitForSelector('main[data-scene="on"] canvas', { timeout: 90_000 });
  await page.waitForFunction(() => Boolean((window as unknown as { __starCatch?: Hook }).__starCatch));
  const ok = page.getByRole("button", { name: "Got it" });
  if (await ok.count()) await ok.first().click();
  await page.waitForTimeout(1500);
  return page;
}

const seen = (page: Page) =>
  page.evaluate((): Seen => {
    const h = (window as unknown as { __starCatch: Hook }).__starCatch;
    return { state: h.sheep.state, x: h.sheep.root.position.x, z: h.sheep.root.position.z, screen: h.body(), t: h.time() };
  });
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const atC = (s: Seen) => Math.hypot(s.x - C.x, s.z - C.z) < 0.04;

async function follow(page: Page, label: string) {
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
  console.log(`ok   ${label}: hopped, moved ${moved.toFixed(0)} px on screen, at C and idle after ${took.toFixed(2)} s of scene time (${(wall / 1000).toFixed(1)} s of wall time in this browser) (${[...states].join(" > ")})`);
  return took;
}

async function tap() {
  const page = await open("hour=22");
  await page.evaluate(() => (window as unknown as { __starCatch: Hook }).__starCatch.sheep.place(1.7, 0.35, -1));
  await page.waitForTimeout(300);
  const before = await seen(page);
  await page.mouse.move(before.screen.x, before.screen.y);
  await frames(page);
  const cursor = await page.evaluate(() => document.querySelector("main canvas")!.getAttribute("style") ?? "");
  assert.match(cursor, /cursor:\s*pointer/, "the pointer cursor shows over the sheep");
  await page.mouse.click(before.screen.x, before.screen.y);
  await follow(page, "click on the sheep");
  await page.waitForTimeout(3000);
  assert.equal((await seen(page)).state, "idle", "it keeps facing the viewer for a while");
  await page.waitForTimeout(1500);
  assert.equal((await seen(page)).state, "graze", "then it wanders again, grazing first");
  console.log("ok   after 4 s facing the viewer, the sheep wanders again");
  await page.mouse.move(20, 300);
  await frames(page);
  const away = await page.evaluate(() => document.querySelector("main canvas")!.getAttribute("style") ?? "");
  assert.doesNotMatch(away, /cursor:\s*pointer/, "no pointer cursor over the empty sky");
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

async function flower() {
  const page = await open("hour=22&bloom=3");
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
  const after = await seen(page);
  assert.notEqual(after.state, "noticed", "a flower click does not reach the sheep");
  console.log(`ok   flower: a click on a flower still picks it and opens ${how}`);
  await page.close();
}

async function keyboard() {
  const page = await open("hour=22");
  await page.evaluate(() => (window as unknown as { __starCatch: Hook }).__starCatch.sheep.place(-0.8, -0.75, 1));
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

async function drawCalls() {
  const page = await open("hour=22");
  await frames(page);
  const withSheep = await page.evaluate(() => (window as unknown as { __starCatch: Hook }).__starCatch.calls());
  await page.evaluate(() => (window as unknown as { __starCatch: Hook }).__starCatch.showSheep(false));
  await frames(page);
  const without = await page.evaluate(() => (window as unknown as { __starCatch: Hook }).__starCatch.calls());
  assert.equal(withSheep - without, 11, `the sheep costs 11 draw calls (${withSheep} with it, ${without} without)`);
  console.log(`ok   draw calls: ${withSheep} with the sheep, ${without} without: the sheep is ${withSheep - without}`);
  await page.close();
}

async function still() {
  const page = await open("hour=22", { still: true });
  const start = await seen(page);
  assert.ok(atC(start), "with reduced motion the sheep starts at C");
  await page.evaluate(() => {
    const h = (window as unknown as { __starCatch: Hook }).__starCatch;
    h.sheep.place(1.45, 0.75, 1);
    h.showSheep(true);
  });
  await frames(page);
  const away = await seen(page);
  await page.mouse.click(away.screen.x, away.screen.y);
  await frames(page);
  const now = await seen(page);
  assert.ok(atC(now), `a tap puts the sheep at C at once (at ${now.x.toFixed(2)}, ${now.z.toFixed(2)})`);
  assert.equal(now.state, "idle");
  await page.mouse.move(20, 300);
  await page.waitForTimeout(400);
  const a = await page.screenshot();
  await page.waitForTimeout(1200);
  const b = await page.screenshot();
  assert.ok(a.equals(b), "nothing animates after the tap");
  console.log("ok   reduced motion: a tap puts the sheep at C in the next frame, and the page is still after");
  await page.close();
}

async function main() {
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  try {
    await tap();
    await flower();
    await keyboard();
    await drawCalls();
    await still();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
