import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import type { Browser, Page } from "playwright";

const URL = process.env.EXPLORE_URL ?? "http://localhost:3100/en-sg/explore";
const { chromium } = createRequire(path.resolve("package.json"))("playwright") as typeof import("playwright");

type Stats = { quality: number; stars: number; trails: number; well: boolean; bursts: boolean; warp: number; power: number; flying: number; lead: [number, number] | null };
type Wool = { x: number; y: number; woolR: number; face: { x: number; y: number } };
type Round = { on: boolean; mix: number; stars: number; sunStrength: number };
type Hook = {
  calls(): number;
  fx: {
    stats(): Stats;
    round(): Round;
    demoTime(): number | null;
    shown(on: boolean): number;
    run(seconds: number): number;
    unwarp(on: boolean): number;
    quality(q: 0 | 1 | 2): void;
    wool(): Wool;
  };
};

const BAD = /Shader Error|Program Info Log|VALIDATE_STATUS|INVALID_|WebGL: |CONTEXT_LOST|GL_INVALID|could not compile|link error|THREE\.WebGLProgram/i;

let browser: Browser;

async function open(query: string, opts: { still?: boolean; viewport?: { width: number; height: number }; errors?: string[] } = {}) {
  const page = await browser.newPage({
    viewport: opts.viewport ?? { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: opts.still ? "reduce" : "no-preference",
  });
  page.on("console", (m) => {
    if (BAD.test(m.text())) opts.errors?.push(m.text());
  });
  page.on("pageerror", (e) => opts.errors?.push(String(e)));
  await page.goto(`${URL}?launched=1&rain=0&${query}`, { waitUntil: "load" });
  await page.waitForSelector('main[data-scene="on"] canvas', { timeout: 90_000 });
  await page.waitForFunction(() => Boolean((window as unknown as { __starCatch?: Hook }).__starCatch?.fx), null, { timeout: 30_000 });
  const ok = page.getByRole("button", { name: "Got it" });
  if (await ok.count()) await ok.first().click();
  await frames(page);
  return page;
}

const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const fxCall = <T>(page: Page, name: keyof Hook["fx"], ...args: unknown[]) =>
  page.evaluate(
    ([n, a]) => {
      const fx = (window as unknown as { __starCatch: { fx: Record<string, (...v: unknown[]) => unknown> } }).__starCatch.fx;
      return fx[n as string]!(...(a as unknown[]));
    },
    [name, args] as const,
  ) as Promise<T>;
const totalCalls = (page: Page) => page.evaluate(() => (window as unknown as { __starCatch: Hook }).__starCatch.calls());

async function ready(page: Page, t: number) {
  await page.waitForFunction((at) => ((window as unknown as { __starCatch: Hook }).__starCatch.fx.demoTime() ?? -1) >= at - 1e-6, t, { timeout: 60_000 });
  await frames(page);
}

async function added(page: Page) {
  for (let i = 0; ; i += 1) {
    const on = await fxCall<number>(page, "shown", true);
    const off = await fxCall<number>(page, "shown", false);
    const again = await fxCall<number>(page, "shown", true);
    if (again === on || i === 5) return on - off;
  }
}

async function notBlank(page: Page, label: string) {
  const png = await page.locator("main canvas").first().screenshot();
  const spread = await page.evaluate(async (b64: string) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    let sq = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4 * 97) {
      const l = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
      sum += l;
      sq += l * l;
      n += 1;
    }
    const mean = sum / n;
    return { mean, sd: Math.sqrt(sq / n - mean * mean) };
  }, png.toString("base64"));
  assert.ok(spread.sd > 8, `${label}: the canvas is not blank (luminance mean ${spread.mean.toFixed(1)}, sd ${spread.sd.toFixed(1)})`);
  console.log(`ok   ${label}: canvas drawn (luminance mean ${spread.mean.toFixed(1)}, sd ${spread.sd.toFixed(1)})`);
}

async function drawCalls() {
  const day = await open("hour=13");
  assert.equal(await added(day), 0, "by day with no round the effects add no draw call");
  const dayRound = await fxCall<Round>(day, "round");
  assert.equal(dayRound.mix, 0, "without fx=demo the sky is never turned for a round");
  console.log(`ok   by day: 0 draw calls added (${await totalCalls(day)} in all), sky untouched`);
  await day.close();

  const night = await open("hour=22");
  assert.equal(await added(night), 1, "at night with no round the motes are one draw call");
  console.log(`ok   at night, no round: 1 draw call added (the motes)`);
  await night.close();

  const page = await open("hour=22&fx=demo&kind=rainbow&t=2.5");
  await ready(page, 2.5);
  const s1 = await fxCall<Stats>(page, "stats");
  assert.ok(s1.stars > 0 && !s1.well, `t=2.5: stars fall and nothing is being absorbed (${JSON.stringify(s1)})`);
  assert.equal(await added(page), 3, "in a round: trails, stars and bursts");
  console.log(`ok   demo round, nothing absorbing: 3 draw calls added`);
  await fxCall(page, "run", 5.6 - (await time(page)));
  const s2 = await fxCall<Stats>(page, "stats");
  assert.ok(s2.well && s2.flying === 1, `t=5.6: the rainbow star is on its spiral (${JSON.stringify(s2)})`);
  assert.equal(await added(page), 4, "while an absorb runs: the well as well");
  console.log(`ok   demo round, absorbing: 4 draw calls added (warp ${s2.warp.toFixed(2)}, well power ${s2.power.toFixed(2)})`);
  await page.close();
}

const time = async (page: Page) => (await fxCall<number | null>(page, "demoTime")) ?? 0;
const seek = async (page: Page, t: number) => {
  await fxCall(page, "run", t - (await time(page)));
  return time(page);
};

async function skyTurn() {
  const page = await open("hour=13&fx=demo&kind=rainbow&t=1.36");
  await ready(page, 1.36);
  const before = await fxCall<Round>(page, "round");
  const t1 = await seek(page, 1.43);
  const night = await fxCall<Round>(page, "round");
  const t2 = await seek(page, 15);
  const back = await fxCall<Round>(page, "round");
  const t3 = await seek(page, 15.95);
  const day = await fxCall<Round>(page, "round");
  await page.close();
  assert.ok(before.mix > 0.9 && before.mix < 1, `t=1.36: still easing (${before.mix.toFixed(4)})`);
  assert.ok(night.mix === 1 && night.stars === 1 && night.sunStrength === 0, `t=${t1.toFixed(2)}: night (${JSON.stringify(night)})`);
  assert.ok(!back.on && back.mix > 0 && back.mix < 1, `t=${t2.toFixed(2)}: easing back (${back.mix.toFixed(3)})`);
  assert.ok(t3 <= 16 && day.mix < 0.01 && day.stars < 0.01 && day.sunStrength > 0.99, `t=${t3.toFixed(2)}: day again (${JSON.stringify(day)})`);
  console.log(
    `ok   ?hour=13&fx=demo: night by 1.4 s (mix ${before.mix.toFixed(3)} at 1.36, ${night.mix} at ${t1.toFixed(2)}), easing back at ${t2.toFixed(2)} (${back.mix.toFixed(2)}), day again at ${t3.toFixed(2)} (stars ${day.stars.toFixed(3)}, sun ${day.sunStrength.toFixed(3)})`,
  );
}

async function changed(page: Page, a: Buffer, b: Buffer, boxes: { x: number; y: number; w: number; h: number }[]) {
  return page.evaluate(
    async ({ a, b, boxes }) => {
      const [ca, cb] = await Promise.all(
        [a, b].map(async (src) => {
          const img = new Image();
          img.src = `data:image/png;base64,${src}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.width;
          c.height = img.height;
          const ctx = c.getContext("2d")!;
          ctx.drawImage(img, 0, 0);
          return ctx;
        }),
      );
      return boxes.map((r) => {
        const da = ca.getImageData(r.x, r.y, r.w, r.h).data;
        const db = cb.getImageData(r.x, r.y, r.w, r.h).data;
        let n = 0;
        for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i]! - db[i]!) + Math.abs(da[i + 1]! - db[i + 1]!) + Math.abs(da[i + 2]! - db[i + 2]!) > 60) n += 1;
        return n;
      });
    },
    { a: a.toString("base64"), b: b.toString("base64"), boxes },
  );
}

async function faceClear(page: Page, viewport: { width: number; height: number }, w: Wool) {
  const rim = (at: Wool) => at.y + 0.2 * 1.3 * at.woolR;
  assert.ok(rim(w) <= w.face.y + 0.5, `${viewport.width}: idle, an ordinary star's hole rim (${rim(w).toFixed(1)}) clears the top of the face (${w.face.y.toFixed(1)})`);
  const face = { x: Math.round(w.face.x - 0.4 * w.woolR), y: Math.round(w.face.y), w: Math.round(0.8 * w.woolR), h: Math.round(0.55 * w.woolR) };
  const withFx = await page.screenshot();
  await fxCall<number>(page, "shown", false);
  const without = await page.screenshot();
  await fxCall<number>(page, "shown", true);
  const [d] = await changed(page, withFx, without, [face]);
  assert.ok(d! <= face.w * face.h * 0.2, `${viewport.width}: mid rainbow absorb, the effects change at most a fifth of the face (${d} of ${face.w * face.h} pixels)`);
  console.log(`ok   ${viewport.width}x${viewport.height}: idle, the hole sits above the face (rim ${rim(w).toFixed(1)} <= face top ${w.face.y.toFixed(1)}); mid rainbow absorb the effects change ${d} of ${face.w * face.h} face pixels`);
  await page.evaluate(() => (window as unknown as { __starCatch: { sheep: { setState(s: string): void } } }).__starCatch.sheep.setState("aim"));
  await fxCall(page, "run", 0.6);
  const aim = await fxCall<Wool>(page, "wool");
  assert.ok(rim(aim) <= aim.face.y + 0.5, `${viewport.width}: aim, the hole rim (${rim(aim).toFixed(1)}) clears the top of the face (${aim.face.y.toFixed(1)})`);
  console.log(`ok   ${viewport.width}x${viewport.height}: aim, the hole sits above the face (rim ${rim(aim).toFixed(1)} <= face top ${aim.face.y.toFixed(1)})`);
}

async function bendsAndLoop() {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const errors: string[] = [];
    const page = await open("hour=22&fx=demo&kind=rainbow&t=5.9", { viewport, errors });
    await ready(page, 5.9);
    const s = await fxCall<Stats>(page, "stats");
    assert.ok(s.warp > 0.5, `t=5.9: the sky warp is strong (${s.warp.toFixed(2)})`);
    const w = await fxCall<Wool>(page, "wool");
    const near = { x: Math.max(0, Math.round(w.x - 160)), y: Math.max(0, Math.round(w.y - 230)), w: 320, h: 150 };
    near.w = Math.min(near.w, viewport.width - near.x);
    const far = { x: 0, y: 0, w: Math.min(260, viewport.width), h: 60 };
    const warped = await page.screenshot();
    await fxCall<number>(page, "unwarp", true);
    await frames(page);
    const flat = await page.screenshot();
    await fxCall<number>(page, "unwarp", false);
    const [n, f] = await changed(page, warped, flat, [near, far]);
    assert.ok(n! >= 6, `${viewport.width}: the sky's own stars move near the sheep during an absorb (${n} pixels changed above the sheep)`);
    assert.ok(f! * 4 <= n!, `${viewport.width}: and far less far from it (${f} pixels in the far corner, ${n} near)`);
    console.log(`ok   ${viewport.width}x${viewport.height}: the sky's stars bend near the sheep at t=5.9 (warp ${s.warp.toFixed(2)}, ${n} pixels changed in the sky above the sheep, ${f} in the far corner)`);
    await faceClear(page, viewport, w);

    const seen = { stars: 0, trails: 0, well: false, flying: 0, warp: 0 };
    let wrapped = false;
    let last = await time(page);
    for (let i = 0; i < 40; i += 1) {
      await fxCall(page, "run", 0.5);
      const now = await time(page);
      const st = await fxCall<Stats>(page, "stats");
      seen.stars = Math.max(seen.stars, st.stars);
      seen.trails = Math.max(seen.trails, st.trails);
      seen.well ||= st.well;
      seen.flying = Math.max(seen.flying, st.flying);
      seen.warp = Math.max(seen.warp, st.warp);
      wrapped ||= now < last;
      last = now;
      if (wrapped && now >= 5.9) break;
    }
    assert.ok(wrapped && last >= 5.9, `${viewport.width}: the demo ran a whole 16 s loop (wrapped and back at ${last.toFixed(2)})`);
    assert.ok(seen.stars >= 5 && seen.trails >= 5 && seen.well && seen.flying >= 2 && seen.warp > 0.4, `${viewport.width}: stars, trails, the well, overlapping absorbs and the sky warp all ran (${JSON.stringify(seen)})`);
    await frames(page);
    assert.deepEqual(errors, [], `${viewport.width}: no shader, program or WebGL error in the console`);
    console.log(`ok   ${viewport.width}x${viewport.height}: a whole demo loop with no shader or WebGL error (${JSON.stringify(seen)})`);
    await notBlank(page, `${viewport.width}x${viewport.height} after the loop`);
    await page.close();
  }
}

async function turquoise() {
  for (const still of [false, true]) {
    const errors: string[] = [];
    const page = await open("hour=22&fx=demo&kind=turquoise&t=3.2", { errors, still });
    await ready(page, 3.2);
    const before = await fxCall<Stats>(page, "stats");
    await fxCall(page, "run", 1.2);
    const mashed = await fxCall<Stats>(page, "stats");
    await fxCall(page, "run", 0.9);
    const caught = await fxCall<Stats>(page, "stats");
    await fxCall(page, "run", 2);
    await frames(page);
    const label = still ? "reduced motion" : "motion";
    assert.ok(before.stars >= 1 && mashed.stars >= 1, `${label}: the turquoise star is drawn while it is tapped (${before.stars}, ${mashed.stars})`);
    if (still) assert.ok(mashed.trails === 0 && caught.flying === 0, `${label}: no trail and nothing flies (${JSON.stringify(caught)})`);
    else assert.ok(before.trails >= 1 && caught.flying >= 1, `${label}: its trail draws and the last tap sends it flying to the wool (${JSON.stringify(caught)})`);
    assert.deepEqual(errors, [], `${label}: no shader, program or WebGL error with a turquoise star drawn, tapped and caught`);
    console.log(`ok   turquoise demo, ${label}: drawn ${mashed.stars}, trails ${mashed.trails}, flying after the last tap ${caught.flying}, no shader or WebGL error`);
    await page.close();
  }
}

async function main() {
  browser = await chromium.launch();
  try {
    await drawCalls();
    await skyTurn();
    await bendsAndLoop();
    await turquoise();
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
