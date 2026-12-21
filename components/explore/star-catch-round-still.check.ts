import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import type { Page } from "playwright";

import { C, dismissNotice, open, play, rest, result, runLive, shot, startRound, toCard, type Opts } from "./star-catch-round.check";

const sharp = createRequire(path.resolve("package.json"))("sharp") as typeof import("sharp");

type Hook = {
  sheep: { state: string; setState(s: string): void; place(x: number, z: number, yaw: number): void; root: { position: { x: number; y: number; z: number } } };
  body(): { x: number; y: number };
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

const AWAY = { x: 1.45, z: 0.75 };

type Pose = { state: string; x: number; y: number; z: number; lift: number };

async function tapWatched(page: Page, opts: Opts) {
  await page.evaluate(({ x, z }) => {
    const h = (window as unknown as { __starCatch: Hook }).__starCatch;
    h.sheep.setState("idle");
    h.sheep.place(x, z, 0);
  }, AWAY);
  await page.waitForFunction(
    ({ x, z }) => {
      const p = (window as unknown as { __starCatch: Hook }).__starCatch.sheep.root.position;
      return Math.abs(p.x - x) < 1e-6 && Math.abs(p.z - z) < 1e-6;
    },
    AWAY,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(300);
  await page.evaluate(`(() => {
    const w = window;
    w.__poses = [];
    w.__posing = true;
    function tick() {
      const s = w.__starCatch.sheep;
      w.__poses.push({ state: s.state, x: s.root.position.x, y: s.root.position.y, z: s.root.position.z, lift: s.root.getObjectByName("rig").position.y });
      if (w.__posing) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  })()`);
  const at = await hook(page, (h) => h.body());
  if (opts.phone) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  await page.waitForSelector("[data-star-catch-card]", { timeout: 30_000 });
  await page.waitForTimeout(1500);
  return (await page.evaluate(() => {
    const w = window as unknown as { __poses: Pose[]; __posing: boolean };
    w.__posing = false;
    return w.__poses;
  })) as Pose[];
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

  const poses = await tapWatched(page, opts);
  const states = [...new Set(poses.map((p) => p.state))];
  const key = (p: Pose) => `${p.x.toFixed(4)},${p.z.toFixed(4)}`;
  const spots = [...new Set(poses.map(key))];
  const lift = Math.max(...poses.map((p) => Math.abs(p.lift)));
  const end = poses.at(-1)!;
  assert.ok(poses.length >= 30, `the sheep was sampled every frame from before the tap until the card had shown for 1.5 s (${poses.length} frames)`);
  assert.deepEqual(states, ["idle"], `under reduced motion the sheep stays idle through the tap, with no trot or hop state (${states.join(",")})`);
  const between = poses.filter((p) => ![AWAY, C].some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-4));
  assert.deepEqual(between.map(key).slice(0, 6), [], `under reduced motion the sheep is only ever where it was put or at the centre, never between (${spots.slice(0, 6).join(" ")})`);
  assert.ok(lift < 1e-4, `under reduced motion the sheep's rig never lifts off the ground: no hop (largest lift ${lift.toFixed(5)})`);
  assert.ok(Math.hypot(end.x - C.x, end.z - C.z) < 1e-4, `the sheep ends at the centre (${key(end)})`);
  console.log(`ok   still: ${poses.length} frames around the tap: state ${states.join(",")}, ${spots.length} place(s), rig lift at most ${lift.toFixed(5)}, ends at the centre`);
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
