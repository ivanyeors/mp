import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Browser, Page } from "playwright";

import { dismissNotice, open, runLive, startRound, toCard, type Opts } from "./star-catch-round.check";

const req = createRequire(path.resolve("package.json"));
const sharp = req("sharp") as typeof import("sharp");

const DEBUG = process.env.PIX_DEBUG ?? "";
const WINDOW = 30;
const BLUR = 10;
const ALONE = 44;
const MOON = 4;
const MOON_LUM = 120;
const SEARCH = 20;
const FAINT = 20;
const FAINT_SHARE = 0.1;
const TOLERANCE = 4;
const CLOSE = 3;
const CLOSE_SHARE = 0.9;
const MEDIAN = 1;
const MOMENTS = [4_000, 9_000, 15_000, 21_000, 27_000];

type Drawn = { t: number; stars: { id: number; kind: string; x: number; y: number }[] };
type Img = { data: Buffer; width: number; height: number };
type Found = { kind: string; d: number; peak: number; floor: number; below: boolean; trailD: number };
type FieldRect = { oy: number; height: number };
type Dev = {
  fx: { hold(on: boolean): void; trails(on: boolean): void; shown(on: boolean): number };
  round: { drawn(): Drawn | null; field(): FieldRect | null };
};

async function freeze(page: Page) {
  await page.waitForTimeout(120);
  const drawn = (await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.round.drawn())) as Drawn;
  const style = await page.addStyleTag({ content: "body * { visibility: hidden !important } canvas { visibility: visible !important }" });
  const trailed = await page.screenshot({ animations: "disabled" });
  await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.trails(false));
  const bare = await page.screenshot({ animations: "disabled" });
  await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.trails(true));
  await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.shown(false));
  const sky = await page.screenshot({ animations: "disabled" });
  await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.shown(true));
  await style.evaluate((el) => el.remove());
  const again = (await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.round.drawn())) as Drawn;
  await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.hold(false));
  assert.equal(again.t, drawn.t, "no frame ran while the canvas was held");
  return { drawn, trailed, bare, sky };
}

async function decode(b: Buffer): Promise<Img> {
  const raw = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: raw.data, width: raw.info.width, height: raw.info.height };
}

const lumAt = (m: Img, px: number, py: number) => {
  const i = (py * m.width + px) * 4;
  return 0.2126 * m.data[i]! + 0.7152 * m.data[i + 1]! + 0.0722 * m.data[i + 2]!;
};

function locate(img: Img, sky: Img, dsf: number, x: number, y: number) {
  const r = WINDOW * dsf;
  const x0 = Math.floor(x * dsf - r);
  const y0 = Math.floor(y * dsf - r);
  const w = 2 * r + 2;
  if (x0 < 0 || y0 < 0 || x0 + w > img.width || y0 + w > img.height) return { skip: "edge" as const };
  let behind = 0;
  const lum = new Float32Array(w * w);
  for (let j = 0; j < w; j += 1)
    for (let i = 0; i < w; i += 1) {
      const s = lumAt(sky, x0 + i, y0 + j);
      lum[j * w + i] = Math.max(0, lumAt(img, x0 + i, y0 + j) - s);
      if (Math.hypot(x0 + i - x * dsf, y0 + j - y * dsf) < MOON * dsf) behind = Math.max(behind, s);
    }
  if (behind > MOON_LUM) return { skip: "moon" as const };
  const b = BLUR * dsf;
  const disc: [number, number][] = [];
  for (let dy = -b; dy <= b; dy += 1) for (let dx = -b; dx <= b; dx += 1) if (dx * dx + dy * dy <= b * b) disc.push([dx, dy]);
  const soft = new Float32Array(w * w);
  let peak = 0;
  let at = 0;
  for (let j = 0; j < w; j += 1)
    for (let i = 0; i < w; i += 1) {
      let sum = 0;
      let n = 0;
      for (const [dx, dy] of disc) {
        const X = i + dx;
        const Y = j + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= w) continue;
        sum += lum[Y * w + X]!;
        n += 1;
      }
      const v = sum / n;
      soft[j * w + i] = v;
      if (v > peak && Math.hypot(x0 + i - x * dsf, y0 + j - y * dsf) <= SEARCH * dsf) {
        peak = v;
        at = j * w + i;
      }
    }
  const floor = [...soft].sort((p, q) => p - q)[Math.floor(soft.length / 4)]!;
  const ax = at % w;
  const ay = (at - ax) / w;
  let sw = 0;
  let sx = 0;
  let sy = 0;
  for (let j = Math.max(0, ay - 2); j <= Math.min(w - 1, ay + 2); j += 1)
    for (let i = Math.max(0, ax - 2); i <= Math.min(w - 1, ax + 2); i += 1) {
      const v = soft[j * w + i]! - peak * 0.9;
      if (v <= 0) continue;
      sw += v;
      sx += v * (i + 0.5);
      sy += v * (j + 0.5);
    }
  return { x: (x0 + sx / sw) / dsf, y: (y0 + sy / sw) / dsf, peak, floor };
}

export const CLAIM =
  `each star is drawn where the game scores it: in held frames, the brightest ${BLUR} px blob over the bare sky within ${SEARCH} px of a star's reported centre ` +
  `lies within ${TOLERANCE} px of it, ${CLOSE_SHARE * 100}% within ${CLOSE} px, the median within ${MEDIAN} px; at most ${FAINT_SHARE * 100}% of stars in the field are too faint to judge (fading in or out); ` +
  `stars closer than ${ALONE} px to another, at the screen's edge or over the moon are not judged`;

async function pixels(browser: Browser, opts: Opts) {
  const dsf = opts.scale ?? 1;
  const name = opts.label.replace(/ /g, "-");
  const { context, page } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(500);
  await toCard(page, opts);
  await startRound(page);
  const found: Found[] = [];
  const skipped = { crowded: 0, edge: 0, moon: 0, faint: 0 };
  const rare = new Set(["gold", "rainbow"]);
  const perFrame: number[] = [];
  const missed: string[] = [];
  let next = 0;
  let held = 0;
  for (;;) {
    const at = MOMENTS[next] ?? Infinity;
    const why = (await page
      .waitForFunction(
        ({ at, rare, gap }) => {
          const r = (window as unknown as { __starCatch: Dev }).__starCatch.round;
          const d = r.drawn();
          const f = r.field();
          if (!d || !f || !d.stars.length) return false;
          if (d.t > 57_000) return "late";
          const why =
            d.t >= at
              ? "moment"
              : d.stars.some(
                    (s) => rare.includes(s.kind) && s.y > f.oy + 60 && s.y < f.oy + f.height - 60 && d.stars.every((o) => o === s || Math.hypot(o.x - s.x, o.y - s.y) >= gap),
                  )
                ? "rare"
                : null;
          if (why) (window as unknown as { __starCatch: Dev }).__starCatch.fx.hold(true);
          return why ?? false;
        },
        { at, rare: [...rare], gap: ALONE + 20 },
        { timeout: 70_000, polling: "raf" },
      )
      .then((h) => h.jsonValue())) as "late" | "moment" | "rare";
    if (why === "late") break;
    if (why === "moment") next += 1;
    held += 1;
    const shots = await freeze(page);
    const { drawn } = shots;
    const field = (await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.round.field())) as FieldRect;
    const [bare, trailed, sky] = await Promise.all([decode(shots.bare), decode(shots.trailed), decode(shots.sky)]);
    assert.equal(bare.width, Math.round(opts.width * dsf), "the screenshot is at the device scale");
    if (DEBUG) {
      writeFileSync(`${DEBUG}/${name}-${held}.png`, shots.trailed);
      writeFileSync(`${DEBUG}/${name}-${held}-bare.png`, shots.bare);
      writeFileSync(`${DEBUG}/${name}-${held}-sky.png`, shots.sky);
      writeFileSync(`${DEBUG}/${name}-${held}.json`, JSON.stringify({ field, stars: drawn.stars }));
      console.log(`${name} hold ${held} ${why} at ${drawn.t.toFixed(0)}: ${drawn.stars.map((q) => `${q.kind}@${q.x.toFixed(0)},${q.y.toFixed(0)}`).join(" ")}`);
    }
    for (const s of drawn.stars) {
      if (drawn.stars.some((o) => o.id !== s.id && Math.hypot(o.x - s.x, o.y - s.y) < ALONE)) {
        skipped.crowded += 1;
        continue;
      }
      const hit = locate(bare, sky, dsf, s.x, s.y);
      if ("skip" in hit) {
        skipped[hit.skip] += 1;
        if (rare.has(s.kind)) missed.push(`${s.kind} at ${drawn.t.toFixed(0)} ms ${hit.skip}`);
        continue;
      }
      const below = s.y > field.oy + field.height;
      if (!below && hit.peak - hit.floor < FAINT) {
        skipped.faint += 1;
        continue;
      }
      if (!below) rare.delete(s.kind);
      const withTrail = locate(trailed, sky, dsf, s.x, s.y);
      const trailD = "skip" in withTrail ? 0 : Math.hypot(withTrail.x - s.x, withTrail.y - s.y);
      found.push({ kind: s.kind, d: Math.hypot(hit.x - s.x, hit.y - s.y), peak: hit.peak, floor: hit.floor, below, trailD });
    }
    const pace = (await page.evaluate(async () => {
      const r = (window as unknown as { __starCatch: Dev }).__starCatch.round;
      const a = r.drawn()!;
      await new Promise((ok) => setTimeout(ok, 150));
      const b = r.drawn()!;
      return b.stars.flatMap((s) => {
        const o = a.stars.find((q) => q.id === s.id);
        return o && b.t > a.t ? [(Math.hypot(s.x - o.x, s.y - o.y) / (b.t - a.t)) * (1000 / 60)] : [];
      });
    })) as number[];
    perFrame.push(...pace);
    if (next >= MOMENTS.length && rare.size === 0) break;
    if (why === "rare") await page.waitForTimeout(400);
  }
  const last = (await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.round.drawn()?.t ?? -1)) as number;
  await context.close();
  assert.ok(last > MOMENTS.at(-1)!, "the round kept running after the holds");
  assert.deepEqual([...rare], [], `a gold and a rainbow star were held and judged (missed: ${missed.join("; ") || "none seen alone in the field"})`);
  const judged = found.filter((f) => !f.below);
  const by = (k: string) => judged.filter((f) => f.kind === k);
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;
  const median = mid(judged.map((f) => f.d));
  const worst = Math.max(...judged.map((f) => f.d));
  console.log(
    `ok   ${opts.label}: ${judged.length} stars inside the field located in ${held} held frames ` +
      `(skipped: ${skipped.crowded} crowded, ${skipped.edge} at an edge, ${skipped.moon} over the moon, ${skipped.faint} faint while fading in or out, ${found.length - judged.length} below the field's floor on their way out); ` +
      ["star", "gold", "rainbow", "turquoise"].map((k) => `${k} ${by(k).length} max ${Math.max(0, ...by(k).map((f) => f.d)).toFixed(2)} px`).join(", ") +
      `; ${judged.filter((f) => f.d <= CLOSE).length} of ${judged.length} within ${CLOSE} px, median ${median.toFixed(2)} px, worst ${worst.toFixed(2)} px; a star moves a median ${mid(perFrame).toFixed(1)} px a frame; ` +
      `with the trails drawn the same frames would read worst ${Math.max(...judged.map((f) => f.trailD)).toFixed(2)} px; weakest peak ${Math.min(...judged.map((f) => f.peak - f.floor)).toFixed(0)} over the sky`,
  );
  assert.ok(judged.length >= 8, `enough stars to judge (${judged.length})`);
  assert.ok(skipped.faint <= FAINT_SHARE * (judged.length + skipped.faint), `nearly every star in the field is drawn brightly (${skipped.faint} faint of ${judged.length + skipped.faint})`);
  for (const f of judged) assert.ok(f.d <= TOLERANCE, `each star's bright blob is within ${TOLERANCE} px of its reported centre (${f.kind}: ${f.d.toFixed(2)} px)`);
  const close = judged.filter((f) => f.d <= CLOSE).length;
  assert.ok(close >= CLOSE_SHARE * judged.length, `at least ${CLOSE_SHARE * 100}% of stars are within ${CLOSE} px (${close} of ${judged.length})`);
  assert.ok(median <= MEDIAN, `the median star is within ${MEDIAN} px of its reported centre (${median.toFixed(2)} px); a frame of lag would move it by about ${mid(perFrame).toFixed(1)} px`);
}

export const CASES: Opts[] = [
  { width: 1440, height: 900, scale: 1, label: "pixels desktop dsf1" },
  { width: 1440, height: 900, scale: 2, label: "pixels desktop dsf2" },
  { width: 390, height: 844, scale: 1, phone: true, label: "pixels phone dsf1" },
  { width: 390, height: 844, scale: 2, phone: true, label: "pixels phone dsf2" },
];

export function runPixels(scale: number) {
  const cases = CASES.filter((c) => c.scale === scale && c.label.includes(process.env.PIX_ONLY ?? ""));
  console.log(`claim: ${CLAIM}`);
  runLive([(b) => Promise.all(cases.map((c) => pixels(b, c))).then(() => undefined)]).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) runPixels(1);
