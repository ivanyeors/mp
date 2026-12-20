import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import type { Page } from "playwright";

import { dismissNotice, open, play, rest, result, runLive, shot, startRound, toCard, type Opts } from "./star-catch-round.check";

const sharp = createRequire(path.resolve("package.json"))("sharp") as typeof import("sharp");

type Hook = {
  sheep: { state: string };
  showSheep(on: boolean): void;
  fx: { stats(): { trails: number; well: boolean }; round(): { mix: number } };
};
const hook = <T>(page: Page, fn: (h: Hook) => T) => page.evaluate(`(${fn.toString()})(window.__starCatch)`) as Promise<T>;

async function still(page: Page) {
  await hook(page, (h) => h.showSheep(false));
  await page.waitForTimeout(600);
  const png = await page.screenshot();
  await hook(page, (h) => h.showSheep(true));
  return png;
}

async function differ(a: Buffer, b: Buffer) {
  const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
  assert.equal(x.data.length, y.data.length, "the two screenshots are the same size");
  let off = 0;
  const px = x.info.width * x.info.height;
  for (let i = 0; i < x.data.length; i += x.info.channels) {
    let d = 0;
    for (let c = 0; c < 3; c += 1) d = Math.max(d, Math.abs(x.data[i + c]! - y.data[i + c]!));
    if (d > 6) off += 1;
  }
  return off / px;
}

const back = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { __starCatch: Hook }).__starCatch.fx.round().mix === 0, null, { timeout: 20_000 });

async function reducedRound(browser: Parameters<Parameters<typeof runLive>[0][number]>[0]) {
  const opts: Opts = { width: 1440, height: 900, still: true, query: "hour=13", label: "still", scale: 1 };
  const { context, page, cdp } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(1500);
  const before = await still(page);
  const restBefore = await rest(page);

  await toCard(page, opts);
  const states = await hook(page, (h) => h.sheep.state);
  assert.equal(states, "idle", "under reduced motion the sheep is at the centre at once, with no hop or trot");
  await startRound(page);
  await page.getByRole("button", { name: "Leave the round" }).click();
  await page.getByRole("button", { name: "Press again to leave" }).click();
  await page.waitForFunction(() => !document.querySelector("[data-part]"), null, { timeout: 10_000 });
  await back(page);
  assert.deepEqual(await rest(page), restBefore, "after leaving, the page's state is as before the tap");
  const left = await differ(before, await still(page));
  console.log(`ok   still: after leaving, ${(left * 100).toFixed(3)}% of pixels differ from the page before the tap (sheep hidden in both)`);
  assert.ok(left < 0.002, "after leaving, the page looks as it did before the tap");

  await toCard(page, opts);
  await startRound(page);
  const samples: { trails: number; well: boolean }[] = [];
  const sampler = setInterval(() => {
    void hook(page, (h) => h.fx.stats())
      .then((s) => samples.push(s))
      .catch(() => undefined);
  }, 1500);
  const played = await play(page, cdp, opts);
  clearInterval(sampler);
  await page.waitForSelector("[data-part=counting]", { timeout: 20_000 }).catch(() => undefined);
  const counting = await page.evaluate(() => document.querySelector("[data-part=counting] [aria-hidden]")?.textContent ?? null);
  const total = await result(page);
  const shown = await page.evaluate(() => document.querySelector('[data-star-catch="result"] [data-total] [aria-hidden]')?.textContent);
  assert.equal(shown, `${total.toLocaleString("en-SG")} stardust`, "the result shows the total at once, with no count-up");
  if (counting !== null) assert.notEqual(counting, "0", "Counting shows the round's own total at once");
  await shot(page, opts, "result");
  assert.ok(played.catches >= 20, `a round can be played under reduced motion (${played.catches} catches)`);
  assert.ok(samples.length >= 5, "the effects were sampled during the round");
  assert.ok(
    samples.every((s) => s.trails === 0 && !s.well),
    `no trail and no well under reduced motion (${JSON.stringify(samples.slice(0, 5))})`,
  );
  await page.locator('[data-star-catch="result"]').getByRole("button", { name: "Close" }).first().click();
  await page.waitForFunction(() => !document.querySelector("[data-star-catch]"), null, { timeout: 10_000 });
  await back(page);
  await page.waitForTimeout(300);
  assert.deepEqual(await rest(page), restBefore, "after closing the dialog, the page's state is as before the tap");
  const closed = await differ(before, await still(page));
  console.log(
    `ok   still: ${played.catches} of ${played.aims.length} aimed clicks caught under reduced motion, total ${total} shown at once; ${samples.length} samples with no trail or well; after closing, ${(closed * 100).toFixed(3)}% of pixels differ from before the tap`,
  );
  assert.ok(closed < 0.002, "after closing the dialog, the page looks as it did before the tap");
  await context.close();
}

runLive([reducedRound]).catch((err) => {
  console.error(err);
  process.exit(1);
});
