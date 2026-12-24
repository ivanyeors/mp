/**
 * A database blip in the middle of a visit: a page met during it shows its
 * fallback, and a moment after the database is back the visitor, moving by
 * links in the same browser tab, must be shown the real page, not the tab's
 * own copy of the fallback.
 *
 *   node scripts/perf/tab-copy-browser.mjs <app origin> <preview database origin>
 *
 * Run against a production build on the preview's stand-in database, or against
 * `next dev`, where React mounts everything twice and no page is saved.
 */
import { createRequire } from "node:module";
import { signedInCookies } from "./preview-session.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const [app, db] = process.argv.slice(2);
if (![app, db].every((u) => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(u ?? ""))) {
  console.error("usage: tab-copy-browser.mjs http://localhost:<app port> http://127.0.0.1:<db port> (local only)");
  process.exit(2);
}

const cookie = (await signedInCookies(db, "owner@preview.local")).map((c) => `${c.name}=${c.value}`).join("; ");
const [product] = await (await fetch(`${db}/rest/v1/products?select=id,content&slug=eq.accessory`)).json();
/** Saving a row as it is drops the pages that read it, so the next visit has to ask the database. */
const dropShop = async () => {
  const res = await fetch(`${app}/api/shop/products/${product.id}`, { method: "PATCH", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ content: product.content }) });
  if (!res.ok) throw new Error(`saving the product: ${res.status}`);
};
const database = (mode) => fetch(`${db}/__preview/fail?mode=${mode}`);

const browser = await chromium.launch();
let failed = 0;

const shopError = (page) => page.getByText("Something went wrong").first();
const productCard = (page) => page.locator('a[href="/en-sg/shop/accessory"]:visible').first();
const noProduct = (page) => page.getByText("Product Not Found").first();
const productPage = (page) => page.getByRole("button", { name: /add to cart/i }).first();
const linkTo = (href) => async (page) => {
  await page.locator(`a[href="${href}"]:visible`).first().click();
};

/**
 * The page the visitor is on is saved. What its links lead to is not, so the tab
 * fetches the fallbacks ahead of the click. (A build that saves no page has no
 * copy to open while the database is down: there it is opened first.)
 */
async function blip(name, { start, toFailure, failure, leave, back, real, recovers = "later" }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  try {
    await dropShop();
    const { headers } = await fetch(app + start);
    // `next dev` names a cache it does not use.
    const saved = headers.has("x-nextjs-cache") && !/no-store|no-cache/.test(headers.get("cache-control") ?? "");
    if (saved) await database("500");
    await page.goto(app + start, { waitUntil: "load", timeout: 90_000 });
    if (!saved) await database("500");
    await page.waitForTimeout(3000);
    await toFailure(page);
    await failure(page).waitFor({ timeout: 15_000 });
    // "later" outlasts the one time the page asks again by itself.
    if (recovers === "later") await page.waitForTimeout(2500);
    await database("off");
    await page.waitForTimeout(2500);
    await leave(page);
    await page.waitForTimeout(1500);
    await back(page);
    let flashed = false;
    for (const until = Date.now() + 2500; Date.now() < until; await page.waitForTimeout(50)) flashed ||= await failure(page).isVisible();
    const shown = (await real(page).isVisible()) && !(await failure(page).isVisible());
    const ok = shown && !(back === openProduct || back === openShop ? flashed : false);
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${!shown ? "STILL the fallback" : ok ? "the real page is shown" : "the fallback was seen first"}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message.split("\n")[0]}`);
  } finally {
    await database("off");
    await context.close();
  }
}

const goBack = (page) => page.goBack();
const openProduct = linkTo("/en-sg/shop/accessory");
const openShop = linkTo("/en-sg/shop");
const product404 = { start: "/en-sg/shop", toFailure: openProduct, failure: noProduct, real: productPage, back: openProduct };
await blip("a product's 404, left by its own link and opened again", { ...product404, leave: openShop });
await blip("a product's 404, left by Back and opened again", { ...product404, leave: goBack });

/** Follow a link the page is given for this, as if it had one there, the way next/link follows its own. */
const followInvented = (href) => async (page) => {
  await page.evaluate((to) => window.next.router.prefetch(to), href);
  await page.waitForTimeout(1000);
  await page.evaluate((to) => {
    const link = document.createElement("a");
    link.href = to;
    link.textContent = to;
    link.addEventListener("click", (event) => { event.preventDefault(); window.next.router.push(to); });
    (document.querySelector("main") ?? document.querySelector(".app-dock")).append(link);
    link.click();
    link.remove();
  }, href);
};

/**
 * A 404 that is true: nothing is loaded or fetched again. Where a saved copy could
 * be wrong the server may be asked (a HEAD): once when a link led there (`asks`),
 * and once when it is left (`asksOnLeaving`).
 */
async function really404(name, { start, missing, says, asks, asksOnLeaving = asks, before = async () => {}, follow = followInvented(missing), signedIn = false }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  if (signedIn) await context.addCookies((await signedInCookies(db, "owner@preview.local")).map((c) => ({ ...c, url: app })));
  const page = await context.newPage();
  try {
    await page.goto(app + start, { waitUntil: "load", timeout: 90_000 });
    await page.waitForTimeout(3000);
    await before(page);
    const seen = { loads: 0, asked: 0, fetched: 0 };
    page.on("request", (request) => {
      const headers = request.headers();
      if (request.resourceType() === "document") seen.loads += 1;
      if (request.method() === "HEAD") seen.asked += 1;
      if (headers.rsc && !headers["next-router-prefetch"]) seen.fetched += 1;
    });
    await follow(page);
    await page.getByText(says).first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(4000);
    const there = { ...seen };
    const still = await page.getByText(says).first().isVisible();
    await page.goBack();
    await page.getByText(says).first().waitFor({ state: "detached", timeout: 10_000 });
    await page.waitForTimeout(2000);
    const emptied = seen.fetched - there.fetched;
    const ok = still && seen.loads === 0 && there.fetched <= 1 && there.asked === (asks ? 1 : 0) && seen.asked - there.asked === (asksOnLeaving ? 1 : 0) && emptied === 0;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${seen.loads} loads, asked ${there.asked} times there and ${seen.asked - there.asked} on leaving, ${emptied} fetched again`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message.split("\n")[0]}`);
  } finally {
    await context.close();
  }
}

await really404("a product that is really gone (a saved page)", { start: "/en-sg/shop", missing: "/en-sg/shop/gone-item", says: "Product Not Found", asks: true });
await really404("a campaign that is not there (Admin Panel)", { start: "/en-sg/settings/campaigns", missing: "/en-sg/settings/campaigns/00000000-0000-4000-8000-00000000dead", says: "Page Not Found", asks: false, signedIn: true });
await really404("an order that is not there (a customer's own page)", { start: "/en-sg/account/orders", missing: "/en-sg/account/orders/NOPE-1", says: "Page Not Found", asks: false, signedIn: true });
await really404("a variant of a product that is not there (made per request)", { start: "/en-sg/shop", missing: "/en-sg/shop/gone-item?variant=x", says: "Product Not Found", asks: false });
await really404("an address the site does not have", { start: "/en-sg/shop", missing: "/en-sg/nope", says: "Page Not Found", asks: false });
await really404("a product that is really gone, reached again by Back", {
  start: "/en-sg/shop",
  says: "Product Not Found",
  asks: false,
  asksOnLeaving: true,
  before: async (page) => {
    await followInvented("/en-sg/shop/gone-item")(page);
    await noProduct(page).waitFor();
    await page.waitForTimeout(3000);
    await followInvented("/en-sg/shop/cart")(page);
    await page.waitForFunction(() => location.pathname === "/en-sg/shop/cart");
    await page.waitForTimeout(2000);
  },
  follow: goBack,
});
await blip("a product's 404 whose database is back as it opens, with nothing pressed", { ...product404, recovers: "at once", leave: async () => {}, back: async () => {} });

const shopDown = { start: "/en-sg/nope", toFailure: openShop, failure: shopError, real: productCard, back: openShop };
await blip("the shop's error state, left by a link and opened again", { ...shopDown, leave: linkTo("/en-sg") });
await blip("the shop's error state, left by Back and opened again", { ...shopDown, leave: goBack });
await blip("the shop's error state, by its Try again button", { ...shopDown, leave: async () => {}, back: (page) => page.getByRole("button", { name: "Try again" }).click() });

await blip("the shop's error state whose database is back as it opens, with nothing pressed", { ...shopDown, recovers: "at once", leave: async () => {}, back: async () => {} });

await browser.close();
process.exit(failed ? 1 : 0);
