import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

import type { Browser, Page } from "playwright";

import { signIn } from "./star-catch-board.check";
import { C, dismissNotice, open, runLive, shot, startRound, toCard, waitForStart, type Opts } from "./star-catch-round.check";

const RETURNING = "sc-47th@preview.local";

type Card = {
  at: number;
  lines: string[];
  opacity: number[];
  actions: string[];
  start: { hit: boolean; visible: boolean } | null;
  rect: { top: number; left: number; right: number; bottom: number };
  focus: string;
};

type Sample = { at: number; opacity: number[]; actions: string[] };
type Watch = { cardAt: number; startAt: number; samples: Sample[] };

async function tapSheep(page: Page, opts: Opts) {
  await page.evaluate(({ x, z }) => {
    const h = (window as unknown as { __starCatch: { sheep: { setState(s: string): void; place(x: number, z: number, yaw: number): void } } }).__starCatch;
    h.sheep.setState("idle");
    h.sheep.place(x, z, 0);
  }, C);
  await page.waitForTimeout(600);
  const body = await page.evaluate(() => (window as unknown as { __starCatch: { body(): { x: number; y: number } } }).__starCatch.body());
  await page.evaluate(() => {
    const w = window as unknown as { __watch: Watch; __cardAt: number };
    const watch: Watch = { cardAt: 0, startAt: 0, samples: [] };
    w.__watch = watch;
    w.__cardAt = 0;
    new MutationObserver((_, o) => {
      if (!watch.cardAt && document.querySelector("[data-star-catch-card]")) {
        watch.cardAt = performance.now();
        w.__cardAt = watch.cardAt;
        for (const ms of [500, 1000, 2000, 2700]) {
          setTimeout(() => {
            const card = document.querySelector("[data-star-catch-card]");
            if (!card) return;
            watch.samples.push({
              at: performance.now() - watch.cardAt,
              opacity: [...card.querySelectorAll<HTMLElement>("[data-part=poem] [data-line]")].map((l) => Number(getComputedStyle(l).opacity)),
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

const read = (page: Page) =>
  page.evaluate((): Card => {
    const card = document.querySelector<HTMLElement>("[data-star-catch-card]")!;
    const lines = [...card.querySelectorAll<HTMLElement>("[data-part=poem] [data-line]")];
    const start = card.querySelector<HTMLElement>('[data-action="start"]');
    const r = card.getBoundingClientRect();
    let hit: { hit: boolean; visible: boolean } | null = null;
    if (start) {
      const s = start.getBoundingClientRect();
      const el = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2);
      hit = { hit: Boolean(el?.closest('[data-action="start"]')), visible: start.checkVisibility({ opacityProperty: true, visibilityProperty: true }) };
    }
    const a = document.activeElement;
    return {
      at: performance.now() - (window as unknown as { __cardAt: number }).__cardAt,
      lines: lines.map((l) => l.textContent ?? ""),
      opacity: lines.map((l) => Number(getComputedStyle(l).opacity)),
      actions: [...card.querySelectorAll("[data-action]")].map((e) => e.getAttribute("data-action") ?? ""),
      start: hit,
      rect: { top: r.top, left: r.left, right: r.right, bottom: r.bottom },
      focus: a?.tagName === "H2" && card.contains(a) ? "title" : (a?.getAttribute("data-action") ?? a?.tagName ?? "none"),
    };
  });

async function until(page: Page, ms: number) {
  const left = ms - (await page.evaluate(() => performance.now() - (window as unknown as { __cardAt: number }).__cardAt));
  if (left > 0) await page.waitForTimeout(left);
}

function inside(card: Card, opts: Opts, when: string) {
  const r = card.rect;
  assert.ok(r.top >= 0 && r.left >= 0 && r.right <= opts.width && r.bottom <= opts.height, `${opts.label}: the card is inside the viewport ${when} (${JSON.stringify(r)})`);
}

export async function poemCard(browser: Browser, opts: Opts) {
  const { context, page } = await open(browser, opts);
  await dismissNotice(page);
  await page.waitForTimeout(500);
  await tapSheep(page, opts);
  await until(page, 500);
  const early = await read(page);
  await shot(page, opts, "card-0.5s");
  assert.equal(early.lines.length, 3, `${opts.label}: the card holds a three-line poem (${JSON.stringify(early.lines)})`);
  assert.ok(early.lines.every((l) => l.length > 0), `${opts.label}: every line of the poem is in the page at once, for a screen reader`);
  assert.equal(early.focus, "title", `${opts.label}: the card's title holds focus while the poem shows`);
  inside(early, opts, "while the poem shows");
  await page.waitForSelector('[data-star-catch-card] [data-action="start"]', { timeout: 10_000 });
  await until(page, 3500);
  await page
    .waitForFunction(() => [...document.querySelectorAll<HTMLElement>("[data-part=poem] [data-line]")].every((l) => getComputedStyle(l).opacity === "1"), null, { timeout: 5000 })
    .catch(() => undefined);
  const late = await read(page);
  await shot(page, opts, "card-3.5s");
  const watch = await watched(page);
  const before = watch.samples.filter((x) => x.at < watch.startAt);
  assert.ok(watch.startAt >= 2800, `${opts.label}: Start appears 3 s after the card opens, measured from the card reaching the page, which can trail the timer under load (${watch.startAt.toFixed(0)} ms)`);
  assert.ok(before.length >= 2 && before[0].at < 1500, `${opts.label}: the card was sampled in its first moments (${before.map((x) => x.at.toFixed(0)).join(", ")} ms)`);
  for (const x of before) {
    assert.deepEqual(x.actions, ["close"], `${opts.label}: at ${x.at.toFixed(0)} ms, before Start appears, the card offers only Close: no Start to press or focus`);
  }
  const first = before[0];
  if (opts.still) {
    assert.ok(first.opacity.every((o) => o === 1), `${opts.label}: with reduced motion every line shows at once (${first.opacity.join(",")} at ${first.at.toFixed(0)} ms)`);
  } else {
    assert.ok(first.at > 1550 + 200 || first.opacity[2] < 0.5, `${opts.label}: the last line has not appeared yet at ${first.at.toFixed(0)} ms (opacity ${first.opacity.join(",")})`);
    assert.ok(
      before.some((x) => x.opacity[0] > x.opacity[2]),
      `${opts.label}: the lines appear one after another (${before.map((x) => `${x.opacity.map((o) => o.toFixed(2)).join(",")} at ${x.at.toFixed(0)} ms`).join("; ")})`,
    );
  }
  assert.ok(late.start?.hit && late.start.visible, `${opts.label}: at ${late.at.toFixed(0)} ms Start shows and is the element under its own centre`);
  assert.ok(late.opacity.every((o) => o === 1), `${opts.label}: by then every line shows (${late.opacity.join(",")})`);
  assert.equal(late.focus, "title", `${opts.label}: Start's appearance does not take focus from the poem`);
  assert.deepEqual(late.actions, ["start", "close"], `${opts.label}: a first-time visitor's card has Start and Close, and no Leaderboard`);
  inside(late, opts, "once Start shows");
  await page.keyboard.press("Tab");
  assert.equal((await read(page)).focus, "start", `${opts.label}: one Tab from the title reaches Start`);
  await startRound(page);
  console.log(
    `ok   ${opts.label}: "${early.lines.join(" / ")}" is in the page at once (opacity ${first.opacity.map((o) => o.toFixed(2)).join(",")} at ${first.at.toFixed(0)} ms), with only Close until Start appears at ${watch.startAt.toFixed(0)} ms; no Leaderboard for this first-time visitor; the title keeps focus, one Tab reaches Start, and Start starts the round`,
  );
  await context.close();
}

export async function returningCard(browser: Browser, opts: Opts) {
  const { context, page } = await open(browser, opts, (c) => signIn(c, RETURNING));
  await dismissNotice(page);
  await toCard(page, opts);
  await waitForStart(page);
  await page.waitForSelector('[data-star-catch-card] [data-action="board"]', { timeout: 15_000 });
  await page.waitForTimeout(700);
  const card = await read(page);
  await shot(page, opts, "card-returning");
  assert.deepEqual(card.actions, ["start", "board", "close"], `${opts.label}: a Customer with a round gets Start, Leaderboard and Close`);
  assert.match((await page.textContent("[data-star-catch-card] [data-part=best]")) ?? "", /^Your best: [\d,]+ stardust$/, `${opts.label}: and their best, quietly`);
  inside(card, opts, "with the Leaderboard and the best");
  await page.click('[data-star-catch-card] [data-action="board"]');
  await page.waitForSelector('[data-star-catch="board"]', { timeout: 30_000 });
  console.log(`ok   ${opts.label}: ${RETURNING} has a round, so the card offers Start, Leaderboard and Close with "Your best", inside the viewport, and the link opens the board`);
  await context.close();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runLive([
    (b) => poemCard(b, { width: 1440, height: 900, scale: 1, label: "poem-desktop" }),
    (b) => poemCard(b, { width: 390, height: 844, phone: true, scale: 1, label: "poem-phone" }),
    (b) => poemCard(b, { width: 1440, height: 900, still: true, scale: 1, label: "poem-still-desktop" }),
    (b) => poemCard(b, { width: 390, height: 844, phone: true, still: true, scale: 1, label: "poem-still-phone" }),
    (b) => returningCard(b, { width: 1440, height: 900, scale: 1, label: "poem-desktop" }),
    (b) => returningCard(b, { width: 390, height: 844, phone: true, scale: 1, label: "poem-phone" }),
  ]).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
