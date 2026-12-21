import assert from "node:assert/strict";
import { createHash, randomInt } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Browser, BrowserContext, CDPSession, Page } from "playwright";

const URL = process.env.EXPLORE_URL ?? "http://localhost:3100/en-sg/explore";
const DB = process.env.PREVIEW_SUPABASE_URL ?? `http://127.0.0.1:${process.env.PREVIEW_SUPABASE_PORT ?? "54329"}`;
const SHOTS = process.env.STAR_CATCH_SHOTS ?? "";
const req = createRequire(path.resolve("package.json"));
const { chromium } = req("playwright") as typeof import("playwright");

export const C = { x: 0.45, z: 0.8 };
export const FORBIDDEN = /star catch|stardust|leaderboard/i;

type Star = { id: number; kind: "star" | "gold" | "rainbow" | "turquoise"; x: number; y: number; vx: number; vy: number; end: number };
type Field = { ox: number; oy: number; width: number; height: number; s: number; field: string };
type SimEvent = { type: string; t: number; star?: number; kind?: string; hits?: number } | null;
type TapRec = { x: number; y: number; at: number; stamp: number; event: SimEvent };
type Read = { phase: string; t: number | null; stars: Star[]; hud: number | null; field: Field | null; last: TapRec | null; rush: boolean; away: boolean; tapCounts: string[] };
type Aim = { id: number; kind: Star["kind"]; x: number; y: number; readT: number; lead: number };

export type Opts = { width: number; height: number; phone?: boolean; still?: boolean; query?: string; scale?: number; label: string };

export async function runLive(steps: ((browser: Browser) => Promise<void>)[]) {
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  try {
    for (const step of steps) await step(browser);
  } finally {
    await browser.close();
  }
}

export async function shot(page: Page, opts: Opts, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const held = await page.evaluate(() => {
    const running = document.getAnimations().filter((a) => a.playState === "running");
    for (const a of running) a.pause();
    (window as unknown as { __held: Animation[] }).__held = running;
    return running.length;
  });
  await page.screenshot({ path: path.join(SHOTS, `${opts.label}-${name}.png`) });
  if (held) await page.evaluate(() => (window as unknown as { __held: Animation[] }).__held.forEach((a) => a.play()));
}

export async function open(
  browser: Browser,
  opts: Opts,
  prepare?: (context: BrowserContext) => Promise<void>,
): Promise<{ context: BrowserContext; page: Page; cdp: CDPSession; sent: Sent }> {
  const context = await browser.newContext({
    viewport: { width: opts.width, height: opts.height },
    deviceScaleFactor: opts.scale ?? (SHOTS ? 2 : 1),
    hasTouch: !!opts.phone,
    isMobile: !!opts.phone,
    reducedMotion: opts.still ? "reduce" : "no-preference",
    extraHTTPHeaders: { "x-forwarded-for": `10.${randomInt(1, 250)}.${randomInt(1, 250)}.${randomInt(1, 250)}` },
  });
  await context.addInitScript(() => {
    const w = window as unknown as { __ga: unknown[]; dataLayer: unknown[] };
    w.__ga = [];
    const layer: unknown[] = Array.isArray(w.dataLayer) ? w.dataLayer : [];
    const push = layer.push.bind(layer);
    layer.push = (...items: unknown[]) => {
      for (const it of items) w.__ga.push(JSON.parse(JSON.stringify(it, (_k, v) => (v instanceof Object && "length" in v && !Array.isArray(v) ? [...(v as unknown[])] : v))));
      return push(...items);
    };
    w.dataLayer = layer;
  });
  if (prepare) await prepare(context);
  const page = await context.newPage();
  const sent = watchRequests(page);
  page.on("pageerror", (e) => console.log(`pageerror: ${e.message}`));
  await page.goto(`${URL}?launched=1&rain=0&${opts.query ?? "hour=22"}`, { waitUntil: "load" });
  await page.waitForSelector('main[data-scene="on"] canvas', { timeout: 90_000 });
  await page.waitForFunction(() => Boolean((window as unknown as { __starCatch?: { round?: unknown } }).__starCatch?.round), null, { timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as { __menus: boolean[] };
    w.__menus = [];
    window.addEventListener("contextmenu", (e) => w.__menus.push(e.defaultPrevented));
  });
  const cdp = await context.newCDPSession(page);
  return { context, page, cdp, sent };
}

export type Sent = { at: number; what: string }[];

export function watchRequests(page: Page): Sent {
  const sent: Sent = [];
  page.on("request", (req) => {
    const action = req.headers()["next-action"];
    if (req.method() === "POST" && action) sent.push({ at: Date.now(), what: `server action ${action.slice(0, 8)}` });
    else if (/google-analytics|googletagmanager|\/g\/collect|analytics/i.test(req.url()) && /star_catch/.test(`${req.url()} ${req.postData() ?? ""}`)) {
      sent.push({ at: Date.now(), what: `analytics ${req.url().slice(0, 60)}` });
    }
  });
  return sent;
}

export async function gaEvents(page: Page) {
  const all = (await page.evaluate(() => (window as unknown as { __ga: unknown[] }).__ga)) as unknown[];
  return all.map((e) => JSON.stringify(e)).filter((e) => e.includes("star_catch"));
}

export async function dismissNotice(page: Page) {
  const ok = page.getByRole("button", { name: "Got it" });
  if (await ok.count()) await ok.first().click();
}

export async function words(page: Page) {
  return page.evaluate(() => {
    const labels = [...document.querySelectorAll("[aria-label],[title],[alt]")]
      .map((e) => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("title") ?? ""} ${e.getAttribute("alt") ?? ""}`)
      .join(" ");
    return `${document.body.innerText} ${document.body.textContent ?? ""} ${labels}`;
  });
}

export const snapshot = (page: Page) =>
  page.evaluate(() => (window as unknown as { __starCatch: { round: { snapshot(): { phase: string } } } }).__starCatch.round.snapshot());

export async function rest(page: Page) {
  return page.evaluate(() => {
    const ui = document.querySelector<HTMLElement>("[data-page-ui]")!;
    const link = document.querySelector<HTMLElement>("header a")!;
    const header = document.querySelector<HTMLElement>("header")!;
    const r = link.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const h = (window as unknown as { __starCatch: { fx: { round(): { on: boolean; mix: number } } } }).__starCatch;
    return {
      ui: ui.dataset.pageUi,
      inert: ui.hasAttribute("inert"),
      opacity: getComputedStyle(ui).opacity,
      headerClickable: Boolean(hit && link.contains(hit)),
      headerShown: header.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && header.getBoundingClientRect().height > 0,
      marked: document.querySelector("[data-round]") !== null,
      dialog: document.querySelector("[data-star-catch],[role=dialog]") !== null,
      hello: [...document.querySelectorAll("button")].some((b) => b.textContent === "Say hello to the sheep"),
      gameParts: document.querySelectorAll("[data-part],[data-star-catch],[data-star-catch-card]").length,
      round: h.fx.round(),
    };
  });
}

export async function toCard(page: Page, opts: Opts) {
  await page.evaluate(({ x, z }) => {
    const h = (window as unknown as { __starCatch: { sheep: { setState(s: string): void; place(x: number, z: number, yaw: number): void } } }).__starCatch;
    h.sheep.setState("idle");
    h.sheep.place(x, z, 0);
  }, C);
  await page.waitForTimeout(600);
  const at = await page.evaluate(() => (window as unknown as { __starCatch: { body(): { x: number; y: number } } }).__starCatch.body());
  if (opts.phone) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  await page.waitForSelector("[data-star-catch-card]", { timeout: 30_000 });
  await page.waitForTimeout(400);
}

export async function waitForStart(page: Page) {
  await page.waitForSelector('[data-star-catch-card] [data-action="start"], [data-star-catch-card] [data-upright]', { timeout: 15_000 });
}

export async function startRound(page: Page) {
  await page.click('[data-star-catch-card] [data-action="start"]');
  await page.waitForFunction(() => (window as unknown as { __starCatch: { round: { snapshot(): { phase: string } } } }).__starCatch.round.snapshot().phase === "playing", null, {
    timeout: 30_000,
  });
}

export async function press(cdp: CDPSession, opts: Opts, x: number, y: number, button: "left" | "right" = "left", touch = false) {
  if (touch) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    return;
  }
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, clickCount: 1 });
}

const read = (page: Page, lead: number) =>
  page.evaluate((lead) => {
    const r = (window as unknown as {
      __starCatch: { round: { snapshot(): { phase: string }; time(): number | null; stars(l: number): unknown[]; field(): unknown; taps(): unknown[] } };
    }).__starCatch.round;
    const taps = r.taps();
    const hud = document.querySelector("[data-part=stardust]")?.textContent;
    const words = [...document.querySelectorAll<HTMLElement>("[data-callout=word]")].filter((e) => getComputedStyle(e).opacity !== "0").map((e) => e.textContent);
    return {
      phase: r.snapshot().phase,
      t: r.time(),
      stars: r.stars(lead),
      field: r.field(),
      hud: hud ? Number(hud.replace(/,/g, "")) : null,
      last: taps.length ? taps[taps.length - 1] : null,
      rush: document.querySelector<HTMLElement>("[data-part=hud]")?.dataset.rush === "1",
      away: words.includes("Got away"),
      tapCounts: [...document.querySelectorAll<HTMLElement>("[data-callout]")]
        .filter((e) => getComputedStyle(e).opacity !== "0" && /^\s*\d[\d,]*\s*\/\s*\d[\d,]*\s*$/.test(e.textContent ?? ""))
        .map((e) => e.textContent ?? ""),
    };
  }, lead) as Promise<Read>;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};

const RARE: Record<Star["kind"], number> = { rainbow: 0, gold: 1, turquoise: 2, star: 3 };
const MASH = 50;
const LOCK_MS = 260;

function choose(stars: Star[], field: Field, taken: Set<number>, lead: number, skip: Set<number>): Star | null {
  const ok = stars.filter(
    (s) =>
      !taken.has(s.id) &&
      !skip.has(s.id) &&
      s.end > lead + 200 &&
      s.x > field.ox + 8 &&
      s.x < field.ox + field.width - 8 &&
      s.y > field.oy + 12 &&
      s.y < field.oy + field.height - 12,
  );
  ok.sort((a, b) => RARE[a.kind] - RARE[b.kind] || Math.hypot(a.vx, a.vy) - Math.hypot(b.vx, b.vy));
  return ok[0] ?? null;
}

const tapCount = (page: Page) => page.evaluate(() => (window as unknown as { __starCatch: { round: { taps(): unknown[] } } }).__starCatch.round.taps().length);

export async function catchOne(page: Page, cdp: CDPSession, opts: Opts, low = false) {
  let target: Star | null = null;
  for (let i = 0; i < 100 && !target; i += 1) {
    const r = await read(page, 120);
    if (r.phase !== "playing" || !r.field) return { target: null, tries: 0, caught: false };
    const f = r.field;
    target = low
      ? (r.stars
          .filter((q) => q.end > 600 && q.x > f.ox + 8 && q.x < f.ox + f.width - 8 && q.y > f.oy + f.height * 0.6 && q.y < f.oy + f.height - 12)
          .sort((a, b) => b.y - a.y)[0] ?? null)
      : choose(r.stars, f, new Set(), 120, new Set());
    if (!target) await page.waitForTimeout(50);
  }
  if (!target) return { target: null, tries: 0, caught: false };
  for (let tries = 1; tries <= 2; tries += 1) {
    const r = await read(page, 60);
    const now = r.stars.find((q) => q.id === target.id);
    if (!now) return { target, tries, caught: false };
    const before = await tapCount(page);
    await press(cdp, opts, now.x, now.y, "left", !!opts.phone);
    await page.waitForTimeout(80);
    const last = (await read(page, 0)).last;
    if ((await tapCount(page)) === before + 1 && last?.event?.type === "catch" && last.event.star === target.id) return { target: { ...target, x: now.x, y: now.y }, tries, caught: true };
  }
  return { target, tries: 2, caught: false };
}

export type Played = {
  aims: Aim[];
  taps: TapRec[];
  maxHud: number;
  catches: number;
  dists: { kind: string; d: number; r: number }[];
  rainbowsSeen: number;
  turquoise: { taps: number; caught: number; gaveWay: number; tapCounts: string[] };
};

export async function play(page: Page, cdp: CDPSession, opts: Opts): Promise<Played> {
  await page.evaluate(() => (window as unknown as { __starCatch: { round: { clearTaps(): void } } }).__starCatch.round.clearTaps());
  const aims: Aim[] = [];
  const taken = new Set<number>();
  const skip = new Set<number>();
  const latencies: number[] = [];
  let lead = 90;
  let maxHud = 0;
  let lastCount = 0;
  const took = new Set<string>();
  const rainbows = new Set<number>();
  const mashed = new Map<number, number>();
  const seenAt = new Map<number, number>();
  const tapCounts = new Set<string>();
  const started = Date.now();
  for (;;) {
    const r = await read(page, lead);
    if (r.hud !== null) maxHud = Math.max(maxHud, r.hud);
    if (r.phase !== "playing" || r.t === null || !r.field) {
      if (r.phase === "playing") continue;
      break;
    }
    if (Date.now() - started > 90_000) throw new Error("the round did not end within 90 s of wall time");
    if (r.last && aims.length > lastCount) {
      const prev = aims[aims.length - 1]!;
      if (r.last.event) latencies.push(r.last.event.t - prev.readT);
      lastCount = aims.length;
      const recent = latencies.slice(-7);
      lead = Math.min(320, Math.max(20, median(recent)));
    }
    for (const s of r.stars) {
      if (s.kind === "turquoise" && !seenAt.has(s.id) && s.x > r.field.ox + 40 && s.x < r.field.ox + r.field.width - 40) seenAt.set(s.id, r.t);
      if (s.kind !== "rainbow" || rainbows.has(s.id)) continue;
      rainbows.add(s.id);
      if (rainbows.size === 2) skip.add(s.id);
    }
    for (const c of r.tapCounts) tapCounts.add(c);
    if (SHOTS) {
      const fresh = r.stars.find((s) => s.kind === "turquoise" && !mashed.has(s.id));
      const since = fresh ? seenAt.get(fresh.id) : undefined;
      if (fresh && since === undefined) skip.add(fresh.id);
      else if (fresh && since !== undefined && r.t - since < 1400) skip.add(fresh.id);
      else if (fresh && since !== undefined) {
        skip.delete(fresh.id);
        if (!took.has("turquoise-flight")) {
          took.add("turquoise-flight");
          await shot(page, opts, "turquoise-flight");
        }
      }
    }
    if (SHOTS) {
      const kinds = new Set(r.stars.map((s) => s.kind));
      const want = (name: string, cond: boolean) => cond && !took.has(name) && took.add(name);
      if (want("mid-round-three-kinds", kinds.size === 3)) await shot(page, opts, "mid-round-three-kinds");
      else if (want("mid-round", r.t > 8000 && r.stars.length >= 3)) await shot(page, opts, "mid-round");
      else if (want("rainbow-rush", r.rush)) await shot(page, opts, "rainbow-rush");
      else if (want("got-away", r.away)) await shot(page, opts, "got-away");
      else if (want("absorb", r.t > 5000 && aims.length > 3 && r.last?.event?.type === "catch" && Date.now() % 3 === 0)) await shot(page, opts, "absorb");
      else if (want("turquoise-mash", [...mashed.values()].some((n) => n >= 10))) await shot(page, opts, "turquoise-mash");
    }
    const locked = r.last?.event?.type === "empty" ? LOCK_MS - (r.t - r.last.event.t) : 0;
    if (locked > 0) {
      await page.waitForTimeout(locked);
      continue;
    }
    const mashing = SHOTS ? choose(r.stars.filter((s) => s.kind === "turquoise"), r.field, taken, lead, skip) : null;
    const target = mashing ?? choose(r.stars, r.field, taken, lead, skip);
    if (!target) {
      await page.waitForTimeout(20);
      continue;
    }
    if (target.kind === "turquoise") {
      const n = (mashed.get(target.id) ?? 0) + 1;
      mashed.set(target.id, n);
      if (n >= MASH) taken.add(target.id);
    } else taken.add(target.id);
    aims.push({ id: target.id, kind: target.kind, x: target.x, y: target.y, readT: r.t, lead });
    await press(cdp, opts, target.x, target.y, "left", !!opts.phone);
    if (SHOTS && target.kind === "turquoise" && mashed.get(target.id) === MASH && !took.has("turquoise-caught")) {
      took.add("turquoise-caught");
      await page.waitForTimeout(140);
      await shot(page, opts, "turquoise-caught");
    }
    if (SHOTS && !took.has("absorb") && target.kind !== "star" && r.t > 5000) {
      took.add("absorb");
      await page.waitForTimeout(120);
      await shot(page, opts, "absorb");
    }
  }
  const taps = (await page.evaluate(() => (window as unknown as { __starCatch: { round: { taps(): unknown[] } } }).__starCatch.round.taps())) as TapRec[];
  assert.equal(taps.length, aims.length, `every aimed click reached the field as one pointerdown (${taps.length} for ${aims.length})`);
  const checks = await page.evaluate(
    (pairs) => {
      const r = (window as unknown as { __starCatch: { round: { simAt(i: number, t: number): { x: number; y: number } | null; radius(k: string, y?: number): number } } }).__starCatch.round;
      return pairs.map(([id, t, kind]) => {
        const sim = t === null ? null : r.simAt(id as number, t as number);
        return { sim, r: r.radius(kind as string, sim?.y) };
      });
    },
    aims.map((a, i) => [a.id, taps[i]!.event?.t ?? null, a.kind] as [number, number | null, string]),
  );
  let catches = 0;
  const dists: Played["dists"] = [];
  const turquoise = { taps: 0, caught: 0, gaveWay: 0, tapCounts: [...tapCounts] };
  const gaveWay = (a: Aim, ev: TapRec["event"]) => a.kind === "turquoise" && ev?.type === "catch" && ev.kind !== "turquoise";
  aims.forEach((a, i) => {
    const ev = taps[i]!.event;
    if (gaveWay(a, ev)) turquoise.gaveWay += 1;
    if (a.kind !== "turquoise" || ev?.type !== "catch" || ev.star !== a.id) return;
    turquoise.taps += 1;
    if (ev.hits === MASH) turquoise.caught += 1;
  });
  aims.forEach((a, i) => {
    const ev = taps[i]!.event;
    if (ev?.type === "catch" && (ev.star === a.id || gaveWay(a, ev))) catches += 1;
    const c = checks[i]!;
    if (c.sim) dists.push({ kind: a.kind, d: Math.hypot(c.sim.x - a.x, c.sim.y - a.y), r: c.r });
  });
  return { aims, taps, maxHud, catches, dists, rainbowsSeen: rainbows.size, turquoise };
}

export async function storedScore(context: BrowserContext, runId: string) {
  const key = (await context.cookies()).find((c) => c.name === "mp_sc_guest")?.value;
  assert.ok(key, "the round left a guest cookie");
  const hash = createHash("sha256").update(key).digest("hex");
  const res = await fetch(`${DB}/rest/v1/rpc/star_catch_run`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ p_run_id: runId, p_guest_key_hash: hash }),
  });
  const rows = (await res.json()) as { status: string; score: number | null }[];
  assert.equal(rows.length, 1, `the fixture holds run ${runId} for this guest`);
  assert.equal(rows[0]!.status, "finished", "the fixture's run is finished");
  return rows[0]!.score!;
}

export async function result(page: Page) {
  await page.waitForSelector('[data-star-catch="result"] [data-total]', { timeout: 40_000 });
  return Number(await page.getAttribute('[data-star-catch="result"] [data-total]', "data-total"));
}

export function report(opts: Opts, p: Played, total: number, stored: number) {
  const ratio = p.catches / p.aims.length;
  const accepted = p.taps.filter((t) => t.event !== null).length;
  const within = p.dists.filter((d) => d.d <= d.r).length / Math.max(1, p.dists.length);
  const ds = p.dists.map((d) => d.d);
  const kinds = (["star", "gold", "rainbow", "turquoise"] as const).map((k) => {
    const idx = p.aims.flatMap((a, i) => (a.kind === k ? [i] : []));
    const caught = idx.filter((i) => p.taps[i]!.event?.type === "catch" && p.taps[i]!.event?.star === p.aims[i]!.id).length;
    return { k, aimed: idx.length, caught };
  });
  console.log(
    `ok   ${opts.label}: ${p.aims.length} ${opts.phone ? "touches" : "clicks"} aimed at a star's drawn centre, ${accepted} accepted, ${p.catches} catches (${(ratio * 100).toFixed(1)}%); ` +
      `drawn centre to scored position at the tap: median ${median(ds).toFixed(1)} px, max ${Math.max(...ds).toFixed(1)} px, ${(within * 100).toFixed(1)}% inside the radius; ` +
      `by kind ${kinds.map((k) => `${k.k} ${k.caught}/${k.aimed}`).join(", ")}; ${p.rainbowsSeen} rainbows seen; ` +
      `turquoise ${p.turquoise.taps} taps, ${p.turquoise.gaveWay} given way to a star in reach, ${p.turquoise.caught} caught in full, tap counts shown ${p.turquoise.tapCounts.length}; dialog ${total}, fixture ${stored}, HUD max ${p.maxHud}`,
  );
  assert.equal(total, stored, "the dialog's total is the fixture's stored score for the run");
  assert.ok(total > 0, "the round scored");
  assert.ok(p.maxHud <= total, `the HUD never showed more than the total (${p.maxHud} > ${total})`);
  for (const k of kinds) assert.ok(k.aimed > 0, `the chooser aimed at every kind (${k.k}: none)`);
  assert.ok(p.turquoise.taps > 0, "the round tapped a turquoise star");
  assert.deepEqual(p.turquoise.tapCounts, [], "no tap count showed by the turquoise star while it was tapped");
  if (SHOTS) return console.log(`note ${opts.label}: screenshot pass at device scale 2, catch rate not judged`);
  assert.ok(p.aims.length >= 25, `enough aimed clicks to judge (${p.aims.length})`);
  assert.ok(ratio >= 0.95, `at least 95% of aimed clicks are catches (${p.catches} of ${p.aims.length})`);
  assert.ok(within >= 0.95, `at least 95% of drawn centres are within the star's radius of the scored position (${(within * 100).toFixed(1)}%)`);
}

export async function fullRound(browser: Browser, opts: Opts) {
  const { context, page, cdp, sent } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(800);
  const before = await words(page);
  assert.doesNotMatch(before, FORBIDDEN, "nothing in the page names the game before the sheep is tapped");
  const restBefore = await rest(page);
  assert.deepEqual(
    { marked: restBefore.marked, dialog: restBefore.dialog, headerShown: restBefore.headerShown, ui: restBefore.ui, inert: restBefore.inert },
    { marked: false, dialog: false, headerShown: true, ui: "on", inert: false },
    "before the tap no round is marked, no dialog is open and the header shows",
  );
  await shot(page, opts, "before-tap");
  await page.waitForTimeout(1500);
  assert.deepEqual(sent, [], "no server action or analytics request before the sheep is tapped");
  assert.deepEqual(await gaEvents(page), [], "no star_catch analytics event before the sheep is tapped");
  await toCard(page, opts);
  await waitForStart(page);
  await shot(page, opts, "card");
  const card = await page.evaluate(() => {
    const r = document.querySelector("[data-star-catch-card]")!.getBoundingClientRect();
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom };
  });
  assert.ok(card.top >= 0 && card.left >= 0 && card.right <= opts.width && card.bottom <= opts.height, `the card is inside the viewport (${JSON.stringify(card)})`);
  assert.deepEqual(
    await page.$$eval("[data-star-catch-card] [data-action]", (els) => els.map((e) => e.getAttribute("data-action"))),
    ["start", "close"],
    "once Start appears a first-time visitor's card offers Start and Close: no Leaderboard before a first play, and nothing that explains the game",
  );
  assert.doesNotMatch(await page.locator("[data-star-catch-card]").innerText(), /how to play/i, "the card has no How to play");
  await page.click('[data-star-catch-card] [data-action="start"]');
  await page.waitForSelector("[data-part=ready]", { timeout: 30_000 });
  await shot(page, opts, "countdown");
  await page.waitForFunction(() => (window as unknown as { __starCatch: { round: { snapshot(): { phase: string } } } }).__starCatch.round.snapshot().phase === "playing", null, {
    timeout: 30_000,
  });
  const during = await rest(page);
  assert.equal(during.inert, true, "the header and footer are inert during the round");
  assert.equal(during.headerClickable, false, "a press on the header's link lands on the field, not the link");
  assert.ok(sent.some((s) => s.what.startsWith("server action")), "the watcher sees the start's server action once Start is pressed");
  assert.ok((await gaEvents(page)).some((e) => e.includes("star_catch_found")), "the watcher sees star_catch_found after the tap");
  const where = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      if (a?.closest("[data-visit-notice]")) return "notice";
      return a?.getAttribute("data-part") ?? a?.tagName ?? "none";
    });
  assert.equal(await where(), "field", "the round starts with focus on the field");
  await page.keyboard.press("Tab");
  assert.equal(await where(), "leave", "one Tab from the field reaches Leave");
  const held: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    await page.waitForTimeout(200);
    held.push(await where());
  }
  assert.ok(held.every((h) => h === "leave"), `focus stays on Leave for 2 s of frames (${held.join(",")})`);
  const visited = new Set<string>();
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press("Tab");
    visited.add(await where());
  }
  const devOnly = process.env.NODE_ENV === "production" ? [] : ["NEXTJS-PORTAL"];
  const outOfPage = ["BODY"];
  for (const v of visited) assert.ok(["leave", "field", "notice", ...outOfPage, ...devOnly].includes(v), `Tab reaches only Leave, the field and the notice bar (focus on ${v}; visited ${[...visited].join(",")})`);
  console.log(`note ${opts.label}: six Tabs from Leave visited ${[...visited].join(", ")}`);
  const field = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-part=field]")!;
    const s = getComputedStyle(el);
    return { touch: s.touchAction, select: s.userSelect, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height };
  });
  assert.equal(field.touch, "none", "the field takes no scroll, pinch or double-tap zoom");
  assert.equal(field.select, "none", "the field selects no text");
  assert.ok(field.w === opts.width && field.h === opts.height, "the field covers the viewport");
  const tapsNow = () => page.evaluate(() => (window as unknown as { __starCatch: { round: { taps(): unknown[] } } }).__starCatch.round.taps().length);
  const tapsBefore = await tapsNow();
  const aim = await page.evaluate(() => {
    const r = (window as unknown as { __starCatch: { round: { field(): { ox: number; oy: number; width: number; height: number } | null } } }).__starCatch.round;
    const f = r.field()!;
    return { x: f.ox + f.width / 2, y: f.oy + f.height / 2 };
  });
  await press(cdp, opts, aim.x, aim.y, "right");
  await page.waitForTimeout(100);
  const menus = await page.evaluate(() => (window as unknown as { __menus: boolean[] }).__menus);
  assert.ok(menus.length > 0 && menus.every(Boolean), `a right click's menu is prevented (${JSON.stringify(menus)})`);
  assert.equal(await tapsNow(), tapsBefore, "a right click inside the field records no tap");
  if (opts.phone) {
    await cdp.send("Input.synthesizePinchGesture", { x: opts.width / 2, y: opts.height / 2, scaleFactor: 2, gestureSourceType: "touch" });
    await cdp.send("Input.synthesizeScrollGesture", { x: opts.width / 2, y: opts.height / 2, yDistance: -300, gestureSourceType: "touch" });
    const view = await page.evaluate(() => ({ scale: window.visualViewport?.scale ?? 1, y: window.scrollY, main: document.querySelector("main")!.scrollTop }));
    assert.deepEqual(view, { scale: 1, y: 0, main: 0 }, "a pinch and a swipe on the field neither zoom nor scroll the page");
  }
  const runId = await page.evaluate(() => (window as unknown as { __starCatch: { round: { runId(): string } } }).__starCatch.round.runId());
  const played = await play(page, cdp, opts);
  await page.waitForSelector("[data-part=counting]", { timeout: 20_000 }).catch(() => undefined);
  await shot(page, opts, "counting");
  const total = await result(page);
  await page.waitForTimeout(SHOTS ? 1200 : 200);
  await shot(page, opts, "result");
  const stored = await storedScore(context, runId);
  report(opts, played, total, stored);
  await page.waitForTimeout(900);
  await page.locator('[data-star-catch="result"]').getByRole("button", { name: "Play again" }).click();
  await page.waitForFunction(() => (window as unknown as { __starCatch: { round: { snapshot(): { phase: string } } } }).__starCatch.round.snapshot().phase === "playing", null, {
    timeout: 30_000,
  });
  assert.equal(await where(), "field", "after Play again the field holds focus for round 2");
  await page.keyboard.press("Escape");
  assert.equal((await snapshot(page)).phase, "playing", "the first Escape in round 2 arms Leave");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-part=field]"), null, { timeout: 10_000 });
  assert.equal((await snapshot(page)).phase, "hidden", "the second Escape in round 2 leaves");
  await page.waitForFunction(() => (window as unknown as { __starCatch: { fx: { round(): { mix: number } } } }).__starCatch.fx.round().mix === 0, null, { timeout: 20_000 });
  await page.waitForTimeout(500);
  const restAfter = await rest(page);
  assert.equal(restAfter.marked, false, "after leaving round 2, no element carries data-round");
  assert.equal(restAfter.dialog, false, "after leaving round 2, no dialog is open");
  assert.equal(restAfter.headerShown, true, "after leaving round 2, the header shows");
  assert.deepEqual(restAfter, restBefore, "after leaving round 2, the page is back to its resting state");
  assert.doesNotMatch(await words(page), FORBIDDEN, "after leaving round 2, nothing in the page names the game");
  await shot(page, opts, "after-close");
  await toCard(page, opts);
  await waitForStart(page);
  await page.waitForSelector('[data-star-catch-card] [data-action="board"]', { timeout: 10_000 });
  assert.deepEqual(
    await page.$$eval("[data-star-catch-card] [data-action]", (els) => els.map((e) => e.getAttribute("data-action"))),
    ["start", "board", "close"],
    "after a round finished in this visit the card offers Start, Leaderboard and Close",
  );
  await shot(page, opts, "card-returning");
  await page.keyboard.press("Escape");
  console.log(`ok   ${opts.label}: during the round the header is inert and unreachable, Tab reaches only Leave and the field, focus held on Leave for 2 s, no request before the tap, the field blocks the menu${opts.phone ? ", pinch and swipe" : ""}; after Play again the field holds focus and Escape leaves round 2; after that the page is as before the tap, and the next card offers the Leaderboard`);
  await context.close();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runLive([(b) => fullRound(b, { width: 1440, height: 900, label: "desktop" })]).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
