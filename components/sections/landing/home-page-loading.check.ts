import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { gzipSync } from "node:zlib";

import type { Browser, BrowserContextOptions, Page, Route } from "playwright";

const URL_HOME = process.env.HOME_URL ?? "http://localhost:3100/en-sg";
const URL_BASELINE = process.env.HOME_BASELINE_URL;
const MORE_SHIFT_THAN_BASELINE = 0.002;
const { chromium } = createRequire(path.resolve("package.json"))("playwright") as typeof import("playwright");

const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

let browser: Browser;
let failures = 0;

async function step(name: string, options: BrowserContextOptions, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  try {
    await run(page);
    assert.deepEqual(errors, [], "no script error on the page");
    console.log(`ok   ${name}`);
  } catch (e) {
    failures += 1;
    console.log(`FAIL ${name}\n     ${String(e).split("\n").slice(0, 4).join("\n     ")}`);
  } finally {
    await context.close();
  }
}

const open = async (page: Page) => {
  await page.goto(URL_HOME, { waitUntil: "load" });
  await page.waitForTimeout(4000);
};
const topOf = (page: Page, id: string) =>
  page.evaluate((slug) => Math.round(document.getElementById(slug)!.getBoundingClientRect().top), id);
const sheet = (page: Page) => page.locator('[role="dialog"][data-state="open"]');

const notice = (page: Page) => page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Reload page" }) });

const AMBASSADORS = 'main #ambassadors [data-slot="sheet-trigger"]';

const HOME_FITTING = { "home-fitting": "HomeFittingSheet" };
const POPUPS: Record<string, string> = {
  "size-matters": "SizeMattersSheet",
  ambassadors: "AmbassadorsSheet",
  "mpillow-basic": "BasicMpillowLearnMoreSheet",
  "mpillow-premium": "PremiumLearnMoreSheet",
  mbolster: "MbolsterLearnMoreSheet",
};
const POPUP_PATH: Record<string, string> = { "size-matters": "/guides/pillow-size", mbolster: "/bolster" };
const textInWarmedUpParts = () => [...Object.values(POPUPS), "BubbleMenu", "BookAppointmentDialog", "ModeToggleMenu"].map((name) => `"${name}"`).concat("/api/support");
const HEAVY = { gsap: "GreenSock", "react-markdown": "mdast" };
const WARM_UP_AFTER_LOAD_MS = 2000;

const chunkUrl = (name: string) => new URL(`/_next/static/chunks/${name}`, URL_HOME).href;
const isChunkUrl = (url: URL) => /\/_next\/static\/chunks\/.+\.js$/.test(url.pathname);

const sources = new Map<string, Promise<string>>();
const sourceOf = (name: string) => {
  if (!sources.has(name)) sources.set(name, fetch(chunkUrl(name)).then((r) => r.text()));
  return sources.get(name)!;
};

type Parts = { inHtml: Set<string>; popup: string; mayWarmUp: Set<string> };

async function readParts(): Promise<Parts> {
  const html = await (await fetch(URL_HOME)).text();
  if (/data-section="home-fitting"/.test(html)) Object.assign(POPUPS, HOME_FITTING);
  const wanted = textInWarmedUpParts();
  const inHtml = new Set([...html.matchAll(/static\/chunks\/([^"'\\?]+\.js)/g)].map((m) => m[1]!));
  const mayWarmUp = new Set<string>();
  const found = new Map<string, string>();
  for (const name of inHtml) {
    for (const [group] of (await sourceOf(name)).matchAll(/\["static\/chunks\/[^\]]+\]/g)) {
      const chunks = [...group.matchAll(/static\/chunks\/([^"]+\.js)/g)].map((m) => m[1]!).filter((c) => !inHtml.has(c));
      for (const chunk of chunks) {
        const source = await sourceOf(chunk);
        const part = wanted.find((name) => source.includes(name));
        if (!part) continue;
        found.set(part, chunk);
        for (const each of chunks) mayWarmUp.add(each);
      }
    }
  }
  assert.deepEqual(wanted.filter((part) => !found.has(part)), [], "each part has a chunk of its own, outside the HTML");
  return { inHtml, popup: chunkUrl(found.get(`"${POPUPS.ambassadors!}"`)!), mayWarmUp };
}

const scriptsAskedFor = (page: Page) =>
  page.evaluate(() => {
    const { loadEventStart } = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return performance
      .getEntriesByType("resource")
      .filter((r) => /\/_next\/static\/chunks\/[^?]+\.js/.test(r.name))
      .map((r) => ({ name: r.name.split("/").at(-1)!, sinceLoad: Math.round(r.startTime - loadEventStart) }));
  });

function scriptsNamedByLinkPrefetches(page: Page) {
  const payloads: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.request().headers()["next-router-prefetch"]) payloads.push(r.text().catch(() => ""));
  });
  return async () => {
    const text = (await Promise.all(payloads)).join();
    return new Set([...text.matchAll(/static\/chunks\/([^"'\\?]+\.js)/g)].map((m) => m[1]!));
  };
}

const dropPlaywrightsOwnPointerMove = (page: Page) =>
  page.addInitScript(() => window.addEventListener("pointermove", (e) => e.stopImmediatePropagation(), true));

async function heavyAmong(names: Iterable<string>) {
  const heavy: string[] = [];
  for (const name of names) {
    const source = await sourceOf(name);
    for (const part of [...Object.values(POPUPS).map((p) => `"${p}"`), ...Object.values(HEAVY)]) {
      if (source.includes(part)) heavy.push(`${part} in ${name}`);
    }
  }
  return heavy;
}

async function warmedUp(page: Page) {
  for (let t = 0; t < 60; t++) {
    const heavy = (await heavyAmong((await scriptsAskedFor(page)).map((s) => s.name))).join();
    if ([...Object.values(POPUPS), ...Object.values(HEAVY)].every((part) => heavy.includes(part))) return;
    await page.waitForTimeout(250);
  }
  assert.fail("the warm-up did not bring every popup, gsap and react-markdown");
}

async function settled(page: Page, id: string) {
  let last = NaN;
  for (let i = 0; i < 40; i++) {
    const now = await topOf(page, id);
    if (now === last) return now;
    last = now;
    await page.waitForTimeout(250);
  }
  return last;
}

type Shift = { total: number; moved: string[] };

async function phoneShift(url: string, flick: boolean): Promise<Shift> {
  const context = await browser.newContext({ ...PHONE, deviceScaleFactor: 3 });
  try {
    const page = await context.newPage();
    const network = await context.newCDPSession(page);
    await network.send("Network.enable");
    await network.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 209_715, uploadThroughput: 96_000 });
    await network.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      const seen = ((window as unknown as { __shift: Shift }).__shift = { total: 0, moved: [] as string[] });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; sources: { node: Element | null; previousRect: DOMRect; currentRect: DOMRect }[] })[]) {
          seen.total += entry.value;
          for (const { node, previousRect, currentRect } of entry.sources) {
            seen.moved.push(`${node?.getAttribute?.("aria-label") ?? node?.textContent?.trim().slice(0, 40)}: ${Math.round(previousRect.y)} to ${Math.round(currentRect.y)}`);
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(url, { waitUntil: "load", timeout: 90_000 });
    await page.locator("main #founder").waitFor();
    for (let i = 0; flick && i < 40; i++) {
      await page.evaluate(() => window.scrollBy(0, 700));
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(4000);
    return await page.evaluate(() => (window as unknown as { __shift: Shift }).__shift);
  } finally {
    await context.close();
  }
}

async function shiftsNoMoreThanBaseline() {
  const name = `phone on a slow network: the page shifts at most ${MORE_SHIFT_THAN_BASELINE} more than the baseline's, left alone and flicked to the bottom`;
  if (!URL_BASELINE) return console.log(`SKIPPED ${name}: set HOME_BASELINE_URL`);
  await step(name, PHONE, async () => {
    for (const flick of [false, true]) {
      const is: Shift[] = [];
      const was: number[] = [];
      for (let i = 0; i < 3; i++) {
        is.push(await phoneShift(URL_HOME, flick));
        was.push((await phoneShift(URL_BASELINE, flick)).total);
      }
      const worst = is.sort((a, b) => b.total - a.total)[0]!;
      const usual = was.sort((a, b) => a - b)[1]!;
      const note = `${flick ? "flicked" : "left alone"}: ${worst.total.toFixed(4)} at worst, baseline ${usual.toFixed(4)}`;
      assert.ok(worst.total <= usual + MORE_SHIFT_THAN_BASELINE, `${note}; ${worst.moved.join("; ")}`);
      console.log(`     ${note}`);
    }
  });
}

async function main() {
  browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
  const parts = await readParts();
  const { popup } = parts;

  for (const [name, options] of [["phone", PHONE], ["desktop", DESKTOP]] as const) {
    await step(`${name}: nothing from another site is fetched until the visitor scrolls`, options, async (page) => {
      const elsewhere: string[] = [];
      page.on("request", (r) => {
        if (r.url().startsWith("http") && new URL(r.url()).host !== new URL(URL_HOME).host) elsewhere.push(r.url());
      });
      await open(page);
      assert.deepEqual(elsewhere, []);
    });

    await step(`${name}: every Learn more opens its popup, Escape closes it, focus returns`, options, async (page) => {
      await page.addInitScript(() => {
        const w = window as unknown as { __skeletons: number };
        w.__skeletons = 0;
        new MutationObserver(() => {
          w.__skeletons += document.querySelectorAll("[data-page-skeleton]").length;
        }).observe(document, { childList: true, subtree: true });
      });
      await open(page);
      const asked: string[] = [];
      page.on("request", (r) => {
        if (!r.headers()["next-router-prefetch"]) asked.push(new URL(r.url()).pathname);
      });
      const links = page.locator('main [data-slot="sheet-trigger"]');
      const count = await links.count();
      assert.equal(count, Object.keys(POPUPS).length);
      for (let i = 0; i < count; i++) {
        const link = links.nth(i);
        await link.scrollIntoViewIfNeeded();
        await link.click();
        await sheet(page).waitFor({ timeout: 10_000 });
        assert.ok((await sheet(page).innerText()).length > 200, "the popup has its text");
        assert.equal(await link.getAttribute("aria-expanded"), "true");
        assert.equal(new URL(page.url()).pathname, new URL(URL_HOME).pathname, "the visitor stays on the page");
        await page.keyboard.press("Escape");
        await sheet(page).waitFor({ state: "detached", timeout: 10_000 });
        const focused = () => link.evaluate((el) => el === document.activeElement);
        for (let t = 0; t < 20 && !(await focused()); t++) await page.waitForTimeout(100);
        assert.ok(await focused(), "focus is back on the link");
        const target = new URL((await link.getAttribute("href"))!, URL_HOME).pathname;
        assert.ok(!asked.includes(target), `${target} was asked for, by a press that opens a popup`);
      }
      assert.equal(await page.evaluate(() => (window as unknown as { __skeletons: number }).__skeletons), 0, "a page skeleton showed");
    });

    await step(`${name}: an untouched page asks for nothing beyond its HTML and its links' prefetches until ${WARM_UP_AFTER_LOAD_MS} ms after load, then only for the parts it warms up`, options, async (page) => {
      assert.deepEqual(await heavyAmong(parts.inHtml), [], "the HTML asks for no popup, gsap or react-markdown");
      await dropPlaywrightsOwnPointerMove(page);
      const prefetches = scriptsNamedByLinkPrefetches(page);
      await page.goto(URL_HOME, { waitUntil: "load" });
      await warmedUp(page);
      await page.waitForTimeout(3000);
      const prefetched = await prefetches();
      const late = (await scriptsAskedFor(page)).filter((s) => !parts.inHtml.has(s.name));
      const early = late.filter((s) => s.sinceLoad < WARM_UP_AFTER_LOAD_MS - 5).map((s) => s.name);
      assert.deepEqual(await heavyAmong(early), [], "no popup, gsap or react-markdown before the warm-up, whoever asks");
      const lazy = late.filter((s) => !prefetched.has(s.name));
      const first = Math.min(...lazy.map((s) => s.sinceLoad));
      assert.ok(first >= WARM_UP_AFTER_LOAD_MS - 5, `the first was asked for ${first} ms after load`);
      assert.deepEqual(lazy.filter((s) => !parts.mayWarmUp.has(s.name)), [], "nothing outside the listed parts");
      const sizes = await Promise.all(late.filter((s) => prefetched.has(s.name)).map(async (s) => gzipSync(await sourceOf(s.name)).length));
      console.log(`     ${name} warm-up: ${lazy.length} scripts, the first ${first} ms after load`);
      console.log(`     ${name} link prefetches: ${sizes.length} scripts, ${(sizes.reduce((a, b) => a + b, 0) / 1024).toFixed(1)} KB gz`);
    });

    await step(`${name}: with data saver on, the warm-up waits for the first touch`, options, async (page) => {
      await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
      await dropPlaywrightsOwnPointerMove(page);
      const prefetches = scriptsNamedByLinkPrefetches(page);
      await page.goto(URL_HOME, { waitUntil: "load" });
      await page.waitForTimeout(6000);
      const prefetched = await prefetches();
      const late = (await scriptsAskedFor(page)).map((s) => s.name).filter((name) => !parts.inHtml.has(name));
      assert.deepEqual(await heavyAmong(late), [], "no popup, gsap or react-markdown");
      assert.deepEqual(late.filter((name) => !prefetched.has(name)), [], "only what link prefetches name");
      await page.evaluate(() => window.scrollBy(0, 10));
      await warmedUp(page);
    });

    await step(`${name}: each popup opens on its first press with the code held back for 2 s`, options, async (page) => {
      for (const [slug, part] of Object.entries(POPUPS)) {
        const held: Route[] = [];
        let holding = true;
        const hold = (route: Route) => {
          const chunk = route.request().url().split("/").at(-1)!;
          if (!holding || parts.inHtml.has(chunk)) return route.continue();
          held.push(route);
        };
        await page.route(isChunkUrl, hold);
        await page.goto(URL_HOME, { waitUntil: "load" });
        const link = page.locator(`main [data-slot="sheet-trigger"][href$="${POPUP_PATH[slug] ?? `/${slug}`}"]`);
        await link.scrollIntoViewIfNeeded();
        await page.waitForFunction((el) => Object.keys(el!).some((k) => k.startsWith("__reactProps")), await link.elementHandle());
        await link.click();
        await page.waitForTimeout(2000);
        assert.ok(held.length > 0, `${part} is still on its way`);
        assert.equal(await sheet(page).count(), 0, `${part} cannot be open yet`);
        holding = false;
        await Promise.all(held.map((route) => route.continue()));
        await sheet(page).waitFor({ timeout: 10_000 });
        assert.equal(await link.getAttribute("aria-expanded"), "true", `${part} is the one that opened`);
        assert.equal(await notice(page).count(), 0, "no failure notice");
        await page.unroute(isChunkUrl, hold);
      }
    });

    await step(`${name}: a Learn more whose popup cannot load says so, stays put, and opens on the next press`, options, async (page) => {
      let refusing = true;
      let refused = 0;
      await page.route(popup, (route) => {
        if (!refusing) return route.continue();
        refused += 1;
        return route.abort();
      });
      await open(page);
      await page.evaluate(() => Object.assign(window, { __samePage: true }));
      const url = page.url();
      await page.locator(AMBASSADORS).scrollIntoViewIfNeeded();
      assert.equal(await notice(page).count(), 0, "a warm-up that fails says nothing");
      const byWarmUp = refused;
      await page.locator(AMBASSADORS).click();
      await notice(page).waitFor({ timeout: 10_000 });
      assert.ok(byWarmUp > 0 && refused > byWarmUp, `the warm-up and the press were both refused (${byWarmUp}, ${refused})`);
      assert.equal(await notice(page).count(), 1);
      assert.equal(await sheet(page).count(), 0);
      refusing = false;
      await notice(page).waitFor({ state: "detached", timeout: 30_000 });
      assert.equal(await sheet(page).count(), 0, "nothing opens by itself once the code is there");
      await page.locator(AMBASSADORS).click();
      await sheet(page).waitFor({ timeout: 10_000 });
      assert.equal(await page.evaluate(() => "__samePage" in window), true, "the page was left or reloaded");
      assert.equal(page.url(), url);
    });

    await step(`${name}: a popup that fails after the visitor went on to customise does not reload that page`, options, async (page) => {
      const held: Route[] = [];
      let holding = true;
      await page.route(popup, (route) => (holding ? void held.push(route) : route.abort()));
      await open(page);
      await page.locator(AMBASSADORS).scrollIntoViewIfNeeded();
      await page.locator(AMBASSADORS).click();
      await page.waitForTimeout(500);
      assert.equal(held.length, 1, "the popup is still on its way");
      await page.evaluate(() => Object.assign(window, { __samePage: true }));
      await page.locator('main #pick-your-mpillow a[href$="/mp-basic"]').click();
      await page.waitForURL(/\/mp-basic/, { timeout: 30_000 });
      await page.waitForTimeout(1000);
      holding = false;
      await held[0]!.abort();
      await page.waitForTimeout(3000);
      assert.equal(await page.evaluate(() => "__samePage" in window), true, "the customiser was reloaded");
      assert.match(page.url(), /\/mp-basic/);
    });

    await step(`${name}: a popup that arrives after the visitor opened something else stays shut`, options, async (page) => {
      const held: Route[] = [];
      await page.route(popup, (route) => void held.push(route));
      await open(page);
      await page.locator(AMBASSADORS).scrollIntoViewIfNeeded();
      await page.locator(AMBASSADORS).click();
      await page.waitForTimeout(500);
      assert.equal(held.length, 1, "the popup is still on its way");
      const picker = page.locator('[role="dialog"][aria-label="Choose your Mpillow tier"]');
      await page.locator('#hero button[aria-haspopup="dialog"]').click();
      await picker.waitFor();
      const arrived = page.waitForResponse(popup);
      await held[0]!.continue();
      await arrived;
      await page.waitForTimeout(1500);
      assert.equal(await sheet(page).count(), 0);
      assert.ok(await picker.isVisible(), "the picker is still the one open");
    });

    await step(`${name}: the tier picker opens, closes on Escape, and continues on the second tap`, options, async (page) => {
      await open(page);
      const trigger = page.locator('#hero button[aria-haspopup="dialog"]');
      const picker = page.locator('[role="dialog"][aria-label="Choose your Mpillow tier"]');
      await trigger.click();
      await picker.waitFor();
      await page.waitForTimeout(1200);
      await page.keyboard.press("Escape");
      await picker.waitFor({ state: "hidden" });
      await trigger.click();
      await picker.waitFor();
      await page.waitForTimeout(1200);
      const premium = picker.locator("button[aria-pressed], a[aria-pressed]").nth(1);
      await premium.click();
      await page.waitForTimeout(900);
      if (options.isMobile) {
        assert.equal(await premium.getAttribute("aria-pressed"), "true", "the first tap only opens the card");
        await premium.click();
      }
      await page.waitForURL(/\/mp-config/, { timeout: 30_000 });
    });

    await step(`${name}: a section link clicked right after load lands on it`, options, async (page) => {
      await page.goto(URL_HOME, { waitUntil: "load" });
      await page.evaluate(() => {
        const a = document.createElement("a");
        a.href = "#founder";
        document.body.append(a);
        a.click();
      });
      await page.waitForTimeout(4000);
      const top = await settled(page, "founder");
      assert.ok(top >= -2 && top <= 200, `founder is at the top of the screen (${top})`);
    });

    await step(`${name}: a flick to the bottom right after load shifts nothing on screen`, options, async (page) => {
      await page.addInitScript(() => {
        const w = window as unknown as { __cls: number };
        w.__cls = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) w.__cls += (e as unknown as { value: number }).value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto(URL_HOME, { waitUntil: "load" });
      await page.locator("main #founder").waitFor({ state: "visible" });
      for (let i = 0; i < 40; i++) {
        await page.evaluate(() => window.scrollBy(0, 700));
        await page.waitForTimeout(50);
      }
      await page.waitForTimeout(4000);
      const seen = await page.evaluate(() => ({
        cls: (window as unknown as { __cls: number }).__cls,
        empty: [...document.querySelectorAll<HTMLElement>("main>[data-section]")].filter((s) => s.offsetHeight < 100).map((s) => s.id),
      }));
      assert.deepEqual(seen.empty, []);
      assert.ok(seen.cls < 0.05, `layout shift ${seen.cls.toFixed(4)}`);
      console.log(`     ${name} fast-scroll layout shift ${seen.cls.toFixed(4)}`);
    });

    await step(`${name}: reviewer photos show at the stories, and a refused photo leaves initials`, options, async (page) => {
      await page.route(/googleusercontent|unsplash/, (route) => route.abort());
      await open(page);
      await page.locator("#stories").scrollIntoViewIfNeeded();
      await page.waitForTimeout(2500);
      const shown = await page.locator('#stories [data-slot="avatar-fallback"]:visible').allInnerTexts();
      assert.ok(shown.length > 0 && shown.every((t) => /^[\p{L}\p{N}]{1,2}$/u.test(t.trim())), JSON.stringify(shown));
    });
  }

  await shiftsNoMoreThanBaseline();

  await step("phone: the room under the hero's buttons is the dock's, at any text size", PHONE, async (page) => {
    for (const fontSize of [16, 24]) {
      const session = await page.context().newCDPSession(page);
      await session.send("Page.setFontSizes", { fontSizes: { standard: fontSize } });
      await open(page);
      const room = await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement("div"));
        probe.style.height = "var(--mobile-bottom-clearance)";
        const buttons = document.querySelector('#hero button[aria-haspopup="dialog"]')!.closest(".mt-auto")!;
        return { hero: getComputedStyle(buttons).paddingBottom, dock: getComputedStyle(probe).height, measured: document.documentElement.style.getPropertyValue("--mobile-dock-height") };
      });
      assert.notEqual(room.measured, "", "the dock was measured");
      assert.equal(room.hero, room.dock, `at ${fontSize} px text`);
    }
  });

  await step("phone: the stories row scrolls with its arrows", PHONE, async (page) => {
    await open(page);
    const right = page.locator('#stories button[aria-label="Scroll right"], #stories button:has-text("Scroll right")').first();
    await right.scrollIntoViewIfNeeded();
    const row = () => page.evaluate(() => Math.max(...[...document.querySelectorAll("#stories *")].map((e) => (getComputedStyle(e).overflowX !== "visible" ? e.scrollLeft : 0))));
    const before = await row();
    await right.click();
    await page.waitForTimeout(1200);
    assert.ok((await row()) > before + 50, `moved from ${before} to ${await row()}`);
  });

  await step("phone: every photo in the stories row is there before the visitor swipes to it", PHONE, async (page) => {
    const photo = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
    await page.route(/googleusercontent|unsplash/, (route) => route.fulfill({ contentType: "image/svg+xml", body: photo }));
    await open(page);
    await page.locator("#stories").scrollIntoViewIfNeeded();
    await page.waitForTimeout(2000);
    assert.ok((await page.locator('#stories [data-slot="avatar-image"]:visible').count()) >= 2, "there is a row to swipe");
    assert.equal(await page.locator('#stories [data-slot="avatar-fallback"]:visible').count(), 0, "cards still on their initials");
  });

  await step("desktop: the reasons glow, scatter dots and ripple under the mouse", DESKTOP, async (page) => {
    await open(page);
    const card = page.locator("#why-choose .card-grid > *").first();
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await card.hover();
    await page.mouse.move(400, 450);
    await card.hover();
    await page.waitForTimeout(1500);
    assert.ok((await page.locator("#why-choose .particle").count()) >= 5, "dots");
    assert.ok(Number(await page.locator(".global-spotlight").first().evaluate((el) => getComputedStyle(el).opacity)) > 0, "spotlight");
    const children = await card.evaluate((el) => el.childElementCount);
    await card.click();
    assert.ok((await card.evaluate((el) => el.childElementCount)) > children, "ripple");
    await page.mouse.move(5, 5);
    await page.waitForTimeout(1200);
    assert.equal(await page.locator("#why-choose .particle").count(), 0, "the dots leave with the mouse");
  });

  await step("phone: the reasons have no mouse effects", PHONE, async (page) => {
    await open(page);
    await page.locator("#why-choose").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.locator("#why-choose .card-grid > *").first().tap();
    await page.waitForTimeout(800);
    assert.equal(await page.locator("#why-choose .particle").count(), 0);
  });

  await step("desktop: a TikTok video opens its player and it closes", DESKTOP, async (page) => {
    await open(page);
    await page.locator("#tiktok").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.locator('#tiktok button[aria-label^="Play video"]').nth(1).dispatchEvent("click");
    const close = page.getByRole("button", { name: /close/i }).first();
    await close.waitFor({ timeout: 10_000 });
    assert.ok((await page.locator('iframe[src*="tiktok.com"]').count()) >= 1, "the player is there");
    await close.click();
    await page.waitForTimeout(800);
    assert.equal(await page.locator('iframe[src*="tiktok.com"]').count(), 0);
  });

  await step("desktop: the review video starts once it is on screen", DESKTOP, async (page) => {
    await open(page);
    assert.equal(await page.locator('main iframe[src*="youtube"]').count(), 0);
    await page.locator("#review").scrollIntoViewIfNeeded();
    await page.locator('#review iframe[src*="youtube"]').waitFor({ timeout: 10_000 });
  });

  await step("phone: the review video waits for a tap", PHONE, async (page) => {
    await open(page);
    const play = page.locator('#review button[aria-label^="Play"]');
    await play.scrollIntoViewIfNeeded();
    assert.equal(await page.locator("#review iframe").count(), 0);
    await play.tap();
    await page.locator('#review iframe[src*="youtube"]').waitFor({ timeout: 10_000 });
  });

  await browser.close();
  if (failures) process.exit(1);
}

void main();
