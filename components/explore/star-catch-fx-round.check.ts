import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import type { Browser } from "playwright";

const URL = process.env.EXPLORE_URL ?? "http://localhost:3100/en-sg/explore";
const { chromium } = createRequire(path.resolve("package.json"))("playwright") as typeof import("playwright");

type Stats = { stars: number; trails: number; well: boolean; warp: number; hole: boolean; sparks: number; rings: number; cues: number };
type Round = { on: boolean; mix: number; rainClouds: number; rain: number };
type Fx = {
  stats(): Stats;
  round(): Round;
  demoTime(): number | null;
  run(seconds: number): number;
  frames(): number;
  setRound(on: boolean): void;
  api: { finish(counts: { star: number; gold: number; rainbow: number }): void };
};
type Win = { __starCatch: { fx: Fx } };

let browser: Browser;

async function open(query: string, still: boolean) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: still ? "reduce" : "no-preference" });
  await page.goto(`${URL}?launched=1&${query}`, { waitUntil: "load" });
  await page.waitForSelector('main[data-scene="on"] canvas', { timeout: 90_000 });
  await page.waitForFunction(() => ((window as unknown as Partial<Win>).__starCatch?.fx.demoTime() ?? -1) > 0, null, { timeout: 60_000 });
  const ok = page.getByRole("button", { name: "Got it" });
  if (await ok.count()) await ok.first().click();
  return page;
}

async function reducedRound() {
  const page = await open("rain=0&hour=22&fx=demo&kind=rainbow", true);
  await page.waitForFunction(() => ((window as unknown as Win).__starCatch.fx.demoTime() ?? 0) > 2, null, { timeout: 60_000 });
  const seen = await page.evaluate(async () => {
    const fx = (window as unknown as Win).__starCatch.fx;
    const out = { steps: 0, looks: 0, rings: 0, stars: 0, t: fx.demoTime() ?? 0, off: "", held: "", extra: "" };
    const t0 = performance.now();
    let mark = t0;
    let frames = fx.frames();
    while (out.t < 6.4 && performance.now() - t0 < 60_000) {
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const t = fx.demoTime() ?? 0;
      if (t < out.t) break;
      const s = fx.stats();
      if (!fx.round().on && !out.off) out.off = t.toFixed(2);
      if ((s.hole || s.well || s.sparks !== 0 || s.warp !== 0 || s.trails !== 0) && !out.extra) out.extra = `t=${t.toFixed(2)} ${JSON.stringify(s)}`;
      out.rings = Math.max(out.rings, s.rings);
      out.stars = Math.max(out.stars, s.stars);
      out.looks += 1;
      if (performance.now() - mark >= 250) {
        if (fx.frames() <= frames && !out.held) out.held = `${frames} frames, still ${fx.frames()} at ${t.toFixed(2)}`;
        frames = fx.frames();
        mark = performance.now();
        out.steps += 1;
      }
      out.t = t;
    }
    return out;
  });
  assert.equal(seen.off, "", `the round is on throughout (off at t=${seen.off})`);
  assert.equal(seen.held, "", `reduced motion, round on, time not held: the scene keeps drawing (${seen.held})`);
  assert.equal(seen.extra, "", `reduced motion draws no hole, well, sparks, warp or trails (${seen.extra})`);
  assert.ok(seen.steps >= 4, `watched the round across ${seen.steps} quarter seconds`);
  assert.ok(seen.t >= 6.4, `the watch reached the end of the catches (t=${seen.t.toFixed(2)})`);
  assert.ok(seen.rings > 0 && seen.stars > 0, `reduced motion: the stars and the rings still show (stars ${seen.stars}, rings ${seen.rings}, ${seen.looks} looks)`);
  console.log(`ok   reduced motion, round on: the scene kept drawing across ${seen.looks} looks to t=${seen.t.toFixed(2)}; stars ${seen.stars}, rings ${seen.rings}; never a hole, well, spark, warp or trail`);

  const still = await page.evaluate(async () => {
    const fx = (window as unknown as Win).__starCatch.fx;
    const t0 = performance.now();
    let last = fx.frames();
    let since = performance.now();
    while (performance.now() - t0 < 20_000) {
      await new Promise<void>((r) => setTimeout(r, 100));
      if (fx.frames() !== last) {
        last = fx.frames();
        since = performance.now();
      } else if (performance.now() - since > 800) return true;
    }
    return false;
  });
  assert.ok(still, "reduced motion, no round: the scene settles and stops drawing");
  const [f1, f2] = await page.evaluate(async () => {
    const fx = (window as unknown as Win).__starCatch.fx;
    fx.api.finish({ star: 1, gold: 0, rainbow: 0 });
    fx.setRound(false);
    for (let i = 0; i < 200 && fx.round().mix > 0; i += 1) await new Promise<void>((r) => requestAnimationFrame(() => r()));
    for (let i = 0; i < 2; i += 1) await new Promise<void>((r) => requestAnimationFrame(() => r()));
    const a = fx.frames();
    for (let i = 0; i < 4; i += 1) await new Promise<void>((r) => requestAnimationFrame(() => r()));
    return [a, fx.frames()];
  });
  assert.ok(f2! > f1!, `reduced motion: after the round, the scene keeps drawing past the 300 ms ease while the end rings still show (${f1} then ${f2} frames)`);
  console.log(`ok   reduced motion, round off: still drawing the end rings once the 300 ms ease is over (${f1} then ${f2} frames)`);
  await page.close();
}

async function reducedQuiet() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await page.goto(`${URL}?launched=1&rain=0&hour=22`, { waitUntil: "load" });
  await page.waitForSelector('main[data-scene="on"] canvas', { timeout: 90_000 });
  await page.waitForFunction(() => Boolean((window as unknown as Partial<Win>).__starCatch?.fx), null, { timeout: 60_000 });
  const [f1, f2] = await page.evaluate(async () => {
    const fx = (window as unknown as Win).__starCatch.fx;
    const out: number[] = [];
    for (const [ms, then] of [
      [0, () => fx.setRound(true)],
      [2500, () => out.push(fx.frames())],
      [800, () => out.push(fx.frames())],
      [0, () => fx.setRound(false)],
    ] as const) {
      const t0 = performance.now();
      for (let i = 0; ms > 0 && (i < 3 || performance.now() - t0 < ms); i += 1) await new Promise<void>((r) => requestAnimationFrame(() => r()));
      then();
    }
    return out;
  });
  assert.ok(f2! > f1!, `reduced motion, a round on with nothing in flight: the scene keeps drawing (${f1} then ${f2} frames)`);
  console.log(`ok   reduced motion: a round with nothing in flight keeps drawing (${f1} then ${f2} frames)`);
  await page.close();
}

async function rainRound() {
  const page = await open("rain=1&hour=22&fx=demo&kind=star&t=0.2", false);
  const run = (to: number) =>
    page.evaluate((at) => {
      const fx = (window as unknown as Win).__starCatch.fx;
      fx.run(Math.max(0, at - (fx.demoTime() ?? 0)));
      return { t: fx.demoTime() ?? 0, round: fx.round() };
    }, to);
  const start = await run(0.2);
  assert.ok(start.round.rainClouds > 0.5, `t=0.2: the rain clouds are up as the round starts (${JSON.stringify(start.round)})`);
  for (const [label, times] of [
    ["in", [0.35, 0.65, 0.95, 1.25, 1.55]],
    ["out", [14.4, 14.75, 15.1, 15.45, 15.8]],
  ] as const) {
    const seen: { t: number; round: Round }[] = [];
    for (const at of times) seen.push(await run(at));
    for (const s of seen) assert.ok(Math.abs(s.round.rainClouds - (1 - s.round.mix)) < 1e-6, `${label} t=${s.t.toFixed(2)}: the rain clouds' opacity follows the ease (${JSON.stringify(s.round)})`);
    seen.slice(1).forEach((s, i) => assert.ok(Math.abs(s.round.rainClouds - seen[i]!.round.rainClouds) < 0.5, `${label}: no jump in the clouds' opacity between ${seen[i]!.t.toFixed(2)} and ${s.t.toFixed(2)}`));
    const values = seen.map((s) => s.round.rainClouds.toFixed(2)).join(" > ");
    console.log(`ok   rain on, easing ${label}: the rain clouds fade with the round (${values})`);
  }
  const full = await run(16 + 1.6);
  assert.ok(full.round.mix === 1 && full.round.rain === 0 && full.round.rainClouds === 0, `full round: no rain and no rain clouds drawn (${JSON.stringify(full.round)})`);
  console.log(`ok   rain on, full round at t=${full.t.toFixed(2)}: no rain, no rain clouds`);
  await page.close();
}

async function main() {
  browser = await chromium.launch();
  try {
    await Promise.all([reducedRound(), reducedQuiet(), rainRound()]);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
