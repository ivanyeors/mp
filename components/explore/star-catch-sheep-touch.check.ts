import assert from "node:assert/strict";

import type { Browser } from "playwright";

import { runLive, open, hook, seen, place, follow, D, F } from "./star-catch-sheep.check";

async function touchReach(browser: Browser) {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 667, height: 375 },
  ]) {
    const page = await open(browser, "hour=22", { touch: true, viewport });
    await place(page, D, -1);
    const hit = (await hook(page, (h) => h.measure())).hit;
    assert.ok(hit.r < 23, `at ${viewport.width}x${viewport.height} the sphere itself is ${(hit.r * 2).toFixed(0)} px across, so 23 px out is outside it`);
    await page.touchscreen.tap(hit.x + 23, hit.y);
    await follow(page, `a touch 23 px from the centre at ${viewport.width}x${viewport.height} (sphere ${(hit.r * 2).toFixed(0)} px across)`);
    await page.close();
  }
}

async function amongFlowers(browser: Browser) {
  const onSheep = await open(browser, "hour=22&bloom=5");
  await onSheep.waitForTimeout(2500);
  await place(onSheep, F, 1);
  const hit = (await hook(onSheep, (h) => h.measure())).hit;
  await onSheep.mouse.click(hit.x, hit.y);
  await follow(onSheep, "the sheep at F among the flowers, tapped on its centre");
  await onSheep.close();

  const onFlower = await open(browser, "hour=22&bloom=5");
  await onFlower.waitForTimeout(2500);
  await place(onFlower, F, 1);
  const cosmos = (await hook(onFlower, (h) => h.flowers()))[0];
  assert.ok(cosmos, "the cosmos is out");
  await onFlower.mouse.click(cosmos.x, cosmos.y);
  await onFlower.getByRole("dialog").waitFor({ timeout: 8000 });
  assert.notEqual((await seen(onFlower)).state, "noticed", "a tap on the flower's centre does not reach the sheep");
  console.log("ok   the sheep at F: a tap on the cosmos's centre picks the cosmos");
  await onFlower.close();
}

runLive([touchReach, amongFlowers]).catch((err) => {
  console.error(err);
  process.exit(1);
});
