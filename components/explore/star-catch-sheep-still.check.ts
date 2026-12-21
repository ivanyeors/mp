import assert from "node:assert/strict";

import type { Browser } from "playwright";

import { runLive, open, hook, seen, place, frames, atC } from "./star-catch-sheep.check";

async function still(browser: Browser) {
  const page = await open(browser, "hour=22", { still: true });
  const start = await seen(page);
  assert.ok(atC(start), "with reduced motion the sheep starts at C");
  await place(page, { x: 1.45, z: 0.75 }, 1);
  const away = await seen(page);
  await page.mouse.click(away.screen.x, away.screen.y);
  await frames(page);
  const now = await seen(page);
  assert.ok(atC(now), `a tap puts the sheep at C at once (at ${now.x.toFixed(2)}, ${now.z.toFixed(2)})`);
  assert.equal(now.state, "idle");
  await page.mouse.move(20, 300);
  const box = await hook(page, (h) => h.measure());
  const clip = { x: Math.floor(box.left - 30), y: Math.floor(box.top - 30), width: Math.ceil(box.right - box.left + 60), height: Math.ceil(box.bottom - box.top + 60) };
  await page.addStyleTag({ content: "[data-star-catch-card]{visibility:hidden !important}" });
  const t0 = Date.now();
  const at = async (s: number) => {
    await page.waitForTimeout(Math.max(0, t0 + s * 1000 - Date.now()));
    return page.screenshot({ clip });
  };
  const a = await at(0.4);
  const b = await at(5);
  assert.equal(await page.getAttribute("[data-star-catch-card]", "data-start"), "shown", "the sheep's poem opened and its Start appeared meanwhile");
  const c = await at(25);
  assert.ok(a.equals(b), "nothing moves in the sheep's region over the overlay's 4 s return to wander");
  assert.ok(a.equals(c), "nothing moves in the sheep's region after a sky tick at 20 s");
  console.log("ok   reduced motion: a tap puts the sheep at C in the next frame; with the poem hidden, its region is identical at 0.4 s, 5 s and 25 s");
  await page.close();
}

runLive([still]).catch((err) => {
  console.error(err);
  process.exit(1);
});
