import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Browser, Page } from "playwright";

import { signIn } from "./star-catch-board.check";
import { C, dismissNotice, open, runLive, shot, startRound, toCard, waitForStart, type Opts } from "./star-catch-round.check";

const RETURNING = "sc-47th@preview.local";
const SHOTS = process.env.STAR_CATCH_SHOTS ?? "";

async function snap(page: Page, opts: Opts, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${opts.label}-${name}.png`) });
}

type Poem = {
  shown: boolean;
  box: { left: number; top: number; width: number; height: number } | null;
  glyphs: { ch: string; x: number; top: number; height: number }[];
  alphas: number[];
  still: boolean | null;
};
type Dev = { fx: { poem(): Poem; poemShown(on: boolean): void; hold(on: boolean): void; quality(q: 0 | 1 | 2): void; cover(x: number, y: number): { width: number } } };
type Sample = { at: number; alphas: number[]; actions: string[] };
type Watch = { cardAt: number; startAt: number; samples: Sample[] };
type Look = {
  at: number;
  draw: string;
  lines: string[];
  read: string;
  hidden: boolean;
  fontPx: number;
  alphas: number[];
  actions: string[];
  start: { hit: boolean; visible: boolean } | null;
  rect: { top: number; left: number; right: number; bottom: number };
  focus: string;
};

async function tapSheep(page: Page, opts: Opts) {
  await page.evaluate(({ x, z }) => {
    const h = (window as unknown as { __starCatch: { sheep: { setState(s: string): void; place(x: number, z: number, yaw: number): void } } }).__starCatch;
    h.sheep.setState("idle");
    h.sheep.place(x, z, 0);
  }, C);
  await page.waitForTimeout(600);
  const body = await page.evaluate(() => (window as unknown as { __starCatch: { body(): { x: number; y: number } } }).__starCatch.body());
  await page.evaluate(() => {
    const w = window as unknown as { __watch: Watch; __cardAt: number; __starCatch: Dev };
    const watch: Watch = { cardAt: 0, startAt: 0, samples: [] };
    w.__watch = watch;
    w.__cardAt = 0;
    new MutationObserver((_, o) => {
      if (!watch.cardAt && document.querySelector("[data-star-catch-card]")) {
        watch.cardAt = performance.now();
        w.__cardAt = watch.cardAt;
        for (const ms of [400, 800, 1200, 1600, 2000, 2600]) {
          setTimeout(() => {
            const card = document.querySelector<HTMLElement>("[data-star-catch-card]");
            if (!card) return;
            const page = [...card.querySelectorAll<HTMLElement>("[data-part=poem] [data-letter]")].map((l) => Number(getComputedStyle(l).opacity));
            watch.samples.push({
              at: performance.now() - watch.cardAt,
              alphas: card.dataset.draw === "sky" ? w.__starCatch.fx.poem().alphas : page,
              actions: [...card.querySelectorAll("[data-action]")].map((e) => e.getAttribute("data-action") ?? ""),
            });
          }, ms);
        }
      }
      if (watch.cardAt && document.querySelector('[data-star-catch-card] [data-action="start"]')) {
        watch.startAt = performance.now() - watch.cardAt;
        o.disconnect();
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  if (opts.phone) await page.touchscreen.tap(body.x, body.y);
  else await page.mouse.click(body.x, body.y);
  await page.waitForFunction(() => (window as unknown as { __cardAt: number }).__cardAt > 0, null, { timeout: 30_000 });
}

const watched = (page: Page) => page.evaluate(() => (window as unknown as { __watch: Watch }).__watch);
const scenePoem = (page: Page) => page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.poem());
const hold = (page: Page, on: boolean) => page.evaluate((on) => (window as unknown as { __starCatch: Dev }).__starCatch.fx.hold(on), on);

const look = (page: Page) =>
  page.evaluate((): Look => {
    const card = document.querySelector<HTMLElement>("[data-star-catch-card]")!;
    const poem = card.querySelector<HTMLElement>("[data-part=poem]")!;
    const lines = [...poem.querySelectorAll<HTMLElement>("[data-line]")];
    const start = card.querySelector<HTMLElement>('[data-action="start"]');
    const r = card.getBoundingClientRect();
    let hit: { hit: boolean; visible: boolean } | null = null;
    if (start) {
      const s = start.getBoundingClientRect();
      const el = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2);
      hit = { hit: Boolean(el?.closest('[data-action="start"]')), visible: start.checkVisibility({ opacityProperty: true, visibilityProperty: true }) };
    }
    const a = document.activeElement;
    const sky = card.dataset.draw === "sky";
    return {
      at: performance.now() - (window as unknown as { __cardAt: number }).__cardAt,
      draw: card.dataset.draw ?? "",
      lines: lines.map((l) => l.textContent ?? ""),
      read: (card.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join("|"),
      hidden: poem.getAttribute("aria-hidden") === "true",
      fontPx: parseFloat(getComputedStyle(poem).fontSize),
      alphas: sky
        ? (window as unknown as { __starCatch: Dev }).__starCatch.fx.poem().alphas
        : [...poem.querySelectorAll<HTMLElement>("[data-letter]")].map((l) => Number(getComputedStyle(l).opacity)),
      actions: [...card.querySelectorAll("[data-action]")].map((e) => e.getAttribute("data-action") ?? ""),
      start: hit,
      rect: { top: r.top, left: r.left, right: r.right, bottom: r.bottom },
      focus: a === card ? "region" : (a?.getAttribute("data-action") ?? a?.tagName ?? "none"),
    };
  });

async function until(page: Page, ms: number) {
  const left = ms - (await page.evaluate(() => performance.now() - (window as unknown as { __cardAt: number }).__cardAt));
  if (left > 0) await page.waitForTimeout(left);
}

function inside(rect: Look["rect"], opts: Opts, what: string) {
  assert.ok(rect.top >= 0 && rect.left >= 0 && rect.right <= opts.width && rect.bottom <= opts.height, `${opts.label}: ${what} is inside the viewport (${JSON.stringify(rect)})`);
}

const shown = (alphas: number[]) => alphas.filter((a) => a > 0).length;
const inOrder = (alphas: number[]) => alphas.every((a, i) => i === 0 || a <= alphas[i - 1] + 1e-6);

export async function poemInSky(browser: Browser, opts: Opts & { page?: boolean }) {
  const { context, page } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(500);
  if (opts.page) await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.quality(0));
  await tapSheep(page, opts);
  await until(page, 1000);
  await hold(page, true);
  const early = await look(page);
  await snap(page, opts, "letters-1s");
  await hold(page, false);
  const draw = opts.page || opts.still ? "page" : "sky";
  const why = opts.still ? "with reduced motion the clouds stand still, so it is page text a cloud cannot hide for good" : "the scene is at its lowest quality, so it is page text";
  assert.equal(early.draw, draw, `${opts.label}: ${draw === "sky" ? "the poem is drawn in the scene, between the clouds" : why}`);
  assert.equal(early.lines.length, 3, `${opts.label}: a three-line poem (${JSON.stringify(early.lines)})`);
  assert.ok(early.hidden, `${opts.label}: the letters are hidden from assistive tech`);
  assert.equal(
    early.read,
    `${early.lines.join("\n")}|Star catch is played by tapping or clicking. Start appears after the poem.`,
    `${opts.label}: the poem is given once, whole, to a screen reader, from the start, then the hint that Start is coming`,
  );
  assert.equal(early.focus, "region", `${opts.label}: the poem's labelled region holds focus`);
  const [lo, hi] = opts.width >= 640 && opts.height >= 560 ? [24, 30] : [16, 18];
  assert.ok(early.fontPx >= lo && early.fontPx <= hi, `${opts.label}: the words are ${early.fontPx}px, between ${lo} and ${hi}`);
  inside(early.rect, opts, "the poem");
  if (draw === "sky") {
    const p = await scenePoem(page);
    assert.ok(p.shown && p.box, `${opts.label}: the scene holds the poem`);
    assert.equal(p.glyphs.map((g) => g.ch).join(""), early.lines.join("").replace(/ /g, ""), `${opts.label}: the scene draws every letter of the page's poem`);
  }
  await page.waitForSelector('[data-star-catch-card] [data-action="start"]', { timeout: 10_000 });
  await until(page, 3500);
  const late = await look(page);
  await shot(page, opts, "start-3.5s");
  const watch = await watched(page);
  const before = watch.samples.filter((x) => x.at < watch.startAt);
  assert.ok(watch.startAt >= 2800, `${opts.label}: Start appears 3 s after the poem opens (${watch.startAt.toFixed(0)} ms)`);
  assert.ok(before.length >= 4 && before[0].at < 1000, `${opts.label}: the poem was sampled from its first moments (${before.map((x) => x.at.toFixed(0)).join(", ")} ms)`);
  for (const x of before) assert.deepEqual(x.actions, ["close"], `${opts.label}: at ${x.at.toFixed(0)} ms only Close is offered: no Start to press or focus`);
  const total = early.lines.join("").replace(/ /g, "").length;
  const counts = before.map((x) => `${shown(x.alphas)}/${x.alphas.length} at ${x.at.toFixed(0)} ms`).join("; ");
  if (opts.still) {
    assert.ok(
      before.every((x) => x.alphas.length === total && x.alphas.every((a) => a === 1)),
      `${opts.label}: with reduced motion every letter shows at once, with no fade (${counts})`,
    );
  } else {
    assert.ok(shown(before[0].alphas) < total, `${opts.label}: at first only some letters are written (${counts})`);
    assert.ok(
      before.every((x) => inOrder(x.alphas)),
      `${opts.label}: letters appear in reading order, each no brighter than the one before (${before.map((x) => x.alphas.map((a) => a.toFixed(1)).join(",")).join(" | ")})`,
    );
    assert.ok(
      before.some((x, i) => i > 0 && shown(x.alphas) > shown(before[i - 1].alphas)),
      `${opts.label}: more letters appear as time passes (${counts})`,
    );
    const lastBefore = before.at(-1)!;
    assert.ok(lastBefore.alphas.every((a) => a === 1), `${opts.label}: every letter is written by ${lastBefore.at.toFixed(0)} ms, before Start appears at ${watch.startAt.toFixed(0)} ms`);
  }
  assert.ok(late.start?.hit && late.start.visible, `${opts.label}: Start shows and is the element under its own centre`);
  assert.ok(late.alphas.every((a) => a === 1), `${opts.label}: once Start shows the poem is whole`);
  assert.equal(late.focus, "region", `${opts.label}: Start's appearance does not take focus`);
  assert.deepEqual(late.actions, ["start", "close"], `${opts.label}: a first-time visitor gets Start and Close, and no Leaderboard`);
  inside(late.rect, opts, "the poem with Start");
  await page.keyboard.press("Tab");
  assert.equal((await look(page)).focus, "start", `${opts.label}: one Tab from the poem reaches Start`);
  await startRound(page);
  console.log(
    `ok   ${opts.label}: "${early.lines.join(" / ")}" drawn ${early.draw === "sky" ? "in the sky" : "as page text"} at ${early.fontPx}px, letters ${counts}; only Close until Start at ${watch.startAt.toFixed(0)} ms; read whole once; focus stays on the poem, one Tab reaches Start, and Start starts the round`,
  );
  await context.close();
}

export async function cloudOverWords(browser: Browser, opts: Opts) {
  const { context, page } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(500);
  await tapSheep(page, opts);
  await waitForStart(page);
  await until(page, 3500);
  await hold(page, true);
  const p = await scenePoem(page);
  assert.ok(p.shown && p.box && p.alphas.every((a) => a === 1), `${opts.label}: the poem is written in the sky`);
  const rows = [...new Set(p.glyphs.map((g) => Math.round(g.top)))].sort((a, b) => a - b);
  const mid = p.glyphs.filter((g) => Math.round(g.top) === rows[1]);
  const target = mid[0];
  const cloud = await page.evaluate(
    ({ x, y }) => (window as unknown as { __starCatch: Dev }).__starCatch.fx.cover(x, y),
    { x: target.x + 6, y: target.top + target.height / 2 },
  );
  const clip = (g: Poem["glyphs"][number]) => ({ x: Math.round(g.x) - 2, y: Math.round(g.top + g.height * 0.25), width: 14, height: Math.round(g.height * 0.5) });
  const grab = async () => Promise.all(p.glyphs.map((g) => page.screenshot({ clip: clip(g) })));
  const withPoem = await grab();
  await shot(page, opts, "cloud");
  await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.poemShown(false));
  const without = await grab();
  await page.evaluate(() => (window as unknown as { __starCatch: Dev }).__starCatch.fx.poemShown(true));
  const i = p.glyphs.indexOf(target);
  assert.ok(withPoem[i].equals(without[i]), `${opts.label}: where the cloud (${cloud.width.toFixed(0)} px wide) passes, the letter "${target.ch}" under it is hidden: the cloud is in front of the words`);
  const seen = p.glyphs.filter((_, k) => !withPoem[k].equals(without[k])).map((g) => g.ch);
  assert.ok(seen.length >= 5, `${opts.label}: away from the cloud the words still show (${seen.length} letters differ with the poem on: ${seen.join("")})`);
  const covered = p.glyphs.filter((_, k) => withPoem[k].equals(without[k])).map((g) => g.ch);
  const start = await look(page);
  assert.ok(start.start?.hit && start.start.visible, `${opts.label}: with a cloud over the words, Start is still the element under its own centre`);
  const close = await page.evaluate(() => {
    const c = document.querySelector<HTMLElement>('[data-star-catch-card] [data-action="close"]')!.getBoundingClientRect();
    return c.width <= 1 && c.height <= 1;
  });
  assert.ok(close, `${opts.label}: and no Close is drawn: a tap away closes the card, and Close is for the keyboard only`);
  await hold(page, false);
  console.log(`ok   ${opts.label}: a front cloud placed over the start of line 2 hides ${covered.length} letters ("${covered.join("")}") while ${seen.length} others still show; Start stays on top and clickable, and no Close is drawn`);
  await context.close();
}

export async function wordsWrapWhole(browser: Browser, opts: Opts) {
  const { context, page } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(500);
  await tapSheep(page, opts);
  await page.evaluate(() => {
    const p = document.querySelector<HTMLElement>("[data-star-catch-card] [data-part=poem]")!;
    p.style.maxWidth = "6em";
  });
  await page.waitForTimeout(300);
  const words = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-star-catch-card] [data-part=poem] [data-word]")].map((w) => ({
      word: w.textContent ?? "",
      tops: [...new Set([...w.querySelectorAll<HTMLElement>("[data-letter]")].map((l) => Math.round(l.getBoundingClientRect().top)))],
    })),
  );
  const rows = new Set(words.flatMap((w) => w.tops)).size;
  assert.ok(rows > 3, `${opts.label}: squeezed to 6em, the poem wraps onto more than its three lines (${rows} rows)`);
  const broken = words.filter((w) => w.tops.length !== 1);
  assert.deepEqual(broken, [], `${opts.label}: no word is broken across two rows`);
  const p = await scenePoem(page);
  const page2 = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-star-catch-card] [data-part=poem] [data-letter]")].map((l) => Math.round(l.getBoundingClientRect().left)),
  );
  assert.deepEqual(
    p.glyphs.map((g) => Math.round(g.x)),
    page2,
    `${opts.label}: the scene follows the words to their new places`,
  );
  console.log(`ok   ${opts.label}: squeezed, the poem wraps onto ${rows} rows with every word whole, and the scene's letters follow the page's`);
  await context.close();
}

export async function contextLost(browser: Browser, opts: Opts) {
  const { context, page } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(500);
  await tapSheep(page, opts);
  await until(page, 1200);
  assert.equal((await look(page)).draw, "sky", `${opts.label}: the poem starts in the sky`);
  await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('main[data-scene="on"] canvas')!;
    (c.getContext("webgl2") ?? c.getContext("webgl"))!.getExtension("WEBGL_lose_context")!.loseContext();
  });
  await page.waitForFunction(() => document.querySelector<HTMLElement>("[data-star-catch-card]")?.dataset.draw === "page", null, { timeout: 5000 });
  await page.waitForTimeout(600);
  const after = await look(page);
  const visible = await page.evaluate(() => document.querySelector<HTMLElement>("[data-star-catch-card] [data-part=poem]")!.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  await shot(page, opts, "context-lost");
  assert.ok(visible && after.alphas.every((a) => a === 1), `${opts.label}: once the scene's context is lost the page text shows every letter (${after.alphas.filter((a) => a === 1).length}/${after.alphas.length})`);
  await page.waitForSelector('[data-star-catch-card] [data-action="start"], [data-star-catch-card] [data-upright]', { timeout: 10_000 });
  assert.equal((await look(page)).draw, "page", `${opts.label}: and it stays page text`);
  console.log(`ok   ${opts.label}: with the WebGL context lost 1.2 s into the poem, the page text took over with all ${after.alphas.length} letters and stayed`);
  await context.close();
}

export async function returningPoem(browser: Browser, opts: Opts) {
  const { context, page } = await open(browser, opts, (c) => signIn(c, RETURNING));
  await dismissNotice(page);
  await toCard(page, opts);
  await waitForStart(page);
  await page.waitForSelector('[data-star-catch-card] [data-action="board"]', { timeout: 15_000 });
  await page.waitForTimeout(700);
  const card = await look(page);
  await shot(page, opts, "returning");
  assert.deepEqual(card.actions, ["start", "board", "close"], `${opts.label}: a Customer with a round gets Start, Leaderboard and Close`);
  const best = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-star-catch-card] [data-part=best]")!;
    const r = el.getBoundingClientRect();
    return { text: el.textContent ?? "", top: Boolean(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("[data-part=best]")) };
  });
  assert.match(best.text, /^Your best: [\d,]+ stardust$/, `${opts.label}: and their best`);
  assert.ok(best.top, `${opts.label}: "Your best" is page text above the scene, so no cloud covers it`);
  inside(card.rect, opts, "the poem with the Leaderboard and the best");
  await page.click('[data-star-catch-card] [data-action="board"]');
  await page.waitForSelector('[data-star-catch="board"]', { timeout: 30_000 });
  console.log(`ok   ${opts.label}: ${RETURNING} has a round, so the poem offers Start, Leaderboard and Close with "${best.text}" above the scene, and the link opens the board`);
  await context.close();
}

export async function landscapeFits(browser: Browser, opts: Opts) {
  const { context, page } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(500);
  await tapSheep(page, opts);
  await waitForStart(page);
  await until(page, 3200);
  const card = await look(page);
  await shot(page, opts, "landscape");
  inside(card.rect, opts, "the poem");
  const clash = await page.evaluate(() => {
    const parts = [...document.querySelectorAll<HTMLElement>("[data-star-catch-card] [data-part=poem], [data-star-catch-card] [data-action]")].map((e) => e.getBoundingClientRect());
    const links = [...document.querySelectorAll<HTMLElement>("header a, header button")].map((e) => e.getBoundingClientRect());
    return links.filter((l) => parts.some((r) => r.left < l.right && l.left < r.right && r.top < l.bottom && l.top < r.bottom)).length;
  });
  assert.equal(clash, 0, `${opts.label}: neither the words nor the controls overlap the header's links`);
  assert.ok(card.fontPx >= 16 && card.fontPx <= 18, `${opts.label}: on a phone on its side the words stay ${card.fontPx}px`);
  console.log(`ok   ${opts.label}: the poem fits a phone on its side at ${card.fontPx}px, clear of the header's links`);
  await context.close();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runLive([
    (b) => poemInSky(b, { width: 1440, height: 900, scale: 1, label: "poem-desktop" }),
    (b) => poemInSky(b, { width: 390, height: 844, phone: true, scale: 1, label: "poem-phone" }),
    (b) => poemInSky(b, { width: 1440, height: 900, still: true, scale: 1, label: "poem-still-desktop" }),
    (b) => poemInSky(b, { width: 390, height: 844, phone: true, still: true, scale: 1, label: "poem-still-phone" }),
    (b) => poemInSky(b, { width: 1440, height: 900, page: true, scale: 1, label: "poem-page-desktop" }),
    (b) => poemInSky(b, { width: 390, height: 844, phone: true, page: true, scale: 1, label: "poem-page-phone" }),
    (b) => cloudOverWords(b, { width: 1440, height: 900, scale: 1, label: "poem-desktop" }),
    (b) => cloudOverWords(b, { width: 390, height: 844, phone: true, scale: 1, label: "poem-phone" }),
    (b) => wordsWrapWhole(b, { width: 1440, height: 900, scale: 1, label: "poem-desktop" }),
    (b) => contextLost(b, { width: 1440, height: 900, scale: 1, label: "poem-desktop" }),
    (b) => landscapeFits(b, { width: 844, height: 390, phone: true, scale: 1, label: "poem-landscape" }),
    (b) => returningPoem(b, { width: 1440, height: 900, scale: 1, label: "poem-desktop" }),
    (b) => returningPoem(b, { width: 390, height: 844, phone: true, scale: 1, label: "poem-phone" }),
  ]).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
