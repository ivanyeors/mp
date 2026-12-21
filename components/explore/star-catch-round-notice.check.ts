import assert from "node:assert/strict";

import type { Page } from "playwright";

import { catchOne, open, runLive, toCard, waitForStart, type Opts } from "./star-catch-round.check";

type Sample = { phase: string; t: number | null; bar: number | null; floor: number | null; scene: number; lowest: number | null };

const sample = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as {
      __starCatch: { floor(): number; round: { snapshot(): { phase: string }; time(): number | null; stars(l: number): { y: number }[]; field(): { oy: number; height: number } | null } };
    }).__starCatch;
    const r = h.round;
    const bar = document.querySelector("[data-visit-notice]")?.getBoundingClientRect().top ?? null;
    const f = r.field();
    const ys = r.stars(0).map((s) => s.y);
    return { phase: r.snapshot().phase, t: r.time(), bar, floor: f ? f.oy + f.height : null, scene: h.floor(), lowest: ys.length ? Math.max(...ys) : null };
  }) as Promise<Sample>;

async function dismissRefits(browser: import("playwright").Browser, opts: Opts) {
  const { context, page, cdp } = await open(browser, opts);
  await page.waitForSelector("[data-visit-notice]", { timeout: 30_000 });
  await page.getByRole("button", { name: "Say hello to the sheep" }).focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector("[data-star-catch-card]", { timeout: 30_000 });
  await page.click('[data-star-catch-card] [data-action="start"]');
  await page.waitForFunction(() => (window as unknown as { __starCatch: { round: { snapshot(): { phase: string } } } }).__starCatch.round.snapshot().phase === "playing", null, {
    timeout: 30_000,
  });
  const before = await sample(page);
  assert.ok(before.bar !== null && before.floor !== null, "the notice and the field are both there");
  assert.ok(before.bar - 8 < before.scene, `at this size the notice is above the scene's floor (${before.bar} - 8 against ${before.scene})`);
  assert.ok(Math.abs(before.floor - (before.bar - 8)) < 1, `here the notice sets the floor: 8 px above it (floor ${before.floor}, notice top ${before.bar})`);
  await page.getByRole("button", { name: "Got it" }).click();
  await page.waitForFunction(() => !document.querySelector("[data-visit-notice]"), null, { timeout: 10_000 });
  await page.waitForTimeout(300);
  const after = await sample(page);
  assert.ok(after.floor !== null && after.floor > before.floor + 5, `after Got it the field is re-fitted lower (${before.floor} then ${after.floor})`);
  const caught = await catchOne(page, cdp, opts, true);
  assert.ok(caught.target && caught.caught, `after the re-fit a tap on the drawn centre of a named star in the lower part of the field catches that star within two tries (${JSON.stringify(caught)})`);
  console.log(
    `ok   ${opts.label}: the notice sets the floor at ${before.floor.toFixed(1)} (its top ${before.bar.toFixed(1)}); after Got it the field re-fits to ${after.floor.toFixed(1)} and a tap at (${caught.target.x.toFixed(0)}, ${caught.target.y.toFixed(0)}) caught ${caught.target.kind} ${caught.target.id} on try ${caught.tries}`,
  );
  await context.close();
}

async function withNotice(browser: import("playwright").Browser, opts: Opts) {
  const { context, page, cdp } = await open(browser, opts);
  await page.waitForSelector("[data-visit-notice]", { timeout: 30_000 });
  const barTop = await page.evaluate(() => document.querySelector("[data-visit-notice]")!.getBoundingClientRect().top);
  await toCard(page, opts);
  await waitForStart(page);
  const reach = await page.evaluate(() => {
    const s = document.querySelector('[data-star-catch-card] [data-action="start"]')!.getBoundingClientRect();
    const hit = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2);
    return { bottom: s.bottom, hit: Boolean(hit?.closest('[data-action="start"]')) };
  });
  assert.ok(reach.hit, "with the notice showing, Start is the element under its own centre");
  assert.ok(reach.bottom <= barTop, `Start sits above the notice (${reach.bottom} > ${barTop})`);
  await page.touchscreen.tap(...(await page.evaluate(() => {
    const s = document.querySelector('[data-star-catch-card] [data-action="start"]')!.getBoundingClientRect();
    return [s.left + s.width / 2, s.top + s.height / 2] as [number, number];
  })));
  await page.waitForFunction(() => (window as unknown as { __starCatch: { round: { snapshot(): { phase: string } } } }).__starCatch.round.snapshot().phase === "playing", null, {
    timeout: 30_000,
  });

  let samples = 0;
  let stars = 0;
  let worst = -Infinity;
  let floorWithBar: number | null = null;
  let floorAfter: number | null = null;
  let dismissed = false;
  let caught: Awaited<ReturnType<typeof catchOne>> | null = null;
  let sceneFloor = 0;
  let barTopSeen = 0;
  const started = Date.now();
  for (;;) {
    const s = await sample(page);
    if (s.phase !== "playing") break;
    if (Date.now() - started > 100_000) throw new Error("the round did not end within 100 s of wall time");
    if (s.t === null || s.floor === null) continue;
    if (s.bar !== null) {
      floorWithBar = s.floor;
      assert.ok(s.floor <= s.bar - 8 + 0.5, `the field ends at least 8 px above the notice (floor ${s.floor}, notice top ${s.bar})`);
      assert.ok(Math.abs(s.floor - Math.min(s.scene, s.bar - 8)) < 1, `the floor is the higher of the scene's floor and 8 px above the notice (floor ${s.floor}, scene ${s.scene}, notice top ${s.bar})`);
      sceneFloor = s.scene;
      barTopSeen = s.bar;
      if (s.lowest !== null) {
        stars += 1;
        worst = Math.max(worst, s.lowest - s.bar);
        assert.ok(s.lowest < s.bar, `every star's drawn centre stays above the notice (star at ${s.lowest}, notice top ${s.bar})`);
      }
      samples += 1;
      if (s.t > 30_000 && !dismissed) {
        dismissed = true;
        await page.getByRole("button", { name: "Got it" }).click();
      }
    } else if (dismissed && floorAfter === null) {
      await page.waitForTimeout(300);
      const settled = await sample(page);
      if (settled.phase !== "playing" || settled.floor === null) break;
      floorAfter = settled.floor;
      caught = await catchOne(page, cdp, opts, true);
      continue;
    }
    await page.waitForTimeout(40);
  }
  assert.ok(samples > 20 && stars > 20, `enough samples while the notice showed (${samples}, ${stars} with stars)`);
  assert.ok(floorWithBar !== null && floorAfter !== null, "the floor was read with the notice and after it");
  assert.ok(Math.abs(floorAfter - sceneFloor) < 1, `after Got it the floor is the scene's own (${floorAfter}, scene ${sceneFloor})`);
  const held = barTopSeen - 8 < sceneFloor;
  if (held) assert.ok(floorAfter > floorWithBar + 5, `the notice held the floor up, so Got it moves it down (${floorWithBar} then ${floorAfter})`);
  assert.ok(caught?.target && caught.caught, `after Got it a tap on the drawn centre of a named star in the lower part of the field catches that star within two tries (${JSON.stringify(caught)})`);
  console.log(
    `ok   ${opts.label}: with the notice showing, Start is reachable above it and for ${samples} samples of the round every star stayed above it ` +
      `(closest ${(-worst).toFixed(1)} px above), and the floor was the scene's own or 8 px above the notice, whichever is higher; ` +
      (held
        ? `after Got it the floor moved from ${floorWithBar.toFixed(1)} to ${floorAfter.toFixed(1)} and a tap caught ${caught.target.kind} ${caught.target.id} on try ${caught.tries}`
        : `at this size the scene's floor (${sceneFloor.toFixed(1)}) is above the notice's top less 8 px (${(barTopSeen - 8).toFixed(1)}), so the notice never held the floor and Got it does not move it (${floorAfter.toFixed(1)}); ` +
          `the tap that caught ${caught.target.kind} ${caught.target.id} after Got it is not proof of a re-fit here (the 720x540 step is)`),
  );
  await context.close();
}

runLive([
  (b) => dismissRefits(b, { width: 720, height: 540, phone: true, label: "phone-landscape" }),
  (b) => withNotice(b, { width: 390, height: 844, phone: true, label: "phone-notice" }),
]).catch((err) => {
  console.error(err);
  process.exit(1);
});
