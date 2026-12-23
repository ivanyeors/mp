import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import type { Browser, BrowserContextOptions, Page, Route } from "playwright";

const URL_HOME = process.env.HOME_URL ?? "http://localhost:3100/en-sg";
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

const AMBASSADORS = 'main #ambassadors [data-slot="sheet-trigger"]';

async function ambassadorsChunk(): Promise<string> {
  const page = await browser.newPage(DESKTOP);
  const scripts: Promise<string | null>[] = [];
  await open(page);
  page.on("response", (r) => {
    if (r.url().includes("/_next/static/chunks/")) {
      scripts.push(r.text().then((t) => (t.includes('"AmbassadorsSheet"') ? r.url() : null), () => null));
    }
  });
  await page.locator(AMBASSADORS).scrollIntoViewIfNeeded();
  await page.locator(AMBASSADORS).click();
  await sheet(page).waitFor();
  const found = (await Promise.all(scripts)).filter((url) => url !== null);
  await page.close();
  assert.equal(found.length, 1, "the ambassadors popup has its own chunk, not fetched before the visitor is near");
  return found[0]!;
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

async function main() {
  browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
  const popup = await ambassadorsChunk();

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
      await open(page);
      const links = page.locator('main [data-slot="sheet-trigger"]');
      const count = await links.count();
      assert.equal(count, 5);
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
      }
    });

    await step(`${name}: a Learn more whose popup cannot load stays put, and opens on the next tap`, options, async (page) => {
      await open(page);
      await page.evaluate(() => Object.assign(window, { __samePage: true }));
      const url = page.url();
      let refusing = true;
      let refused = 0;
      await page.route(popup, (route) => {
        if (!refusing) return route.continue();
        refused += 1;
        return route.abort();
      });
      await page.locator(AMBASSADORS).scrollIntoViewIfNeeded();
      await page.waitForTimeout(1500);
      const byPreload = refused;
      await page.locator(AMBASSADORS).click();
      await page.waitForTimeout(2500);
      assert.ok(byPreload > 0 && refused > byPreload, `the preload and the tap were both refused (${byPreload}, ${refused})`);
      assert.equal(await sheet(page).count(), 0);
      assert.equal(await page.evaluate(() => "__samePage" in window), true, "the page was left or reloaded");
      refusing = false;
      await page.waitForTimeout(1500);
      assert.equal(await sheet(page).count(), 0, "nothing opens by itself once the network is back");
      await page.locator(AMBASSADORS).click();
      await sheet(page).waitFor({ timeout: 10_000 });
      assert.equal(page.url(), url);
    });

    await step(`${name}: a popup that fails after the visitor went on to customise does not reload that page`, options, async (page) => {
      await open(page);
      const held: Route[] = [];
      let holding = true;
      await page.route(popup, (route) => (holding ? void held.push(route) : route.abort()));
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
      await open(page);
      const held: Route[] = [];
      await page.route(popup, (route) => void held.push(route));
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
