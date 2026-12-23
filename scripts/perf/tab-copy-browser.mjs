/**
 * A database blip in the middle of a visit: a page met during it shows its
 * fallback, and a moment after the database is back the visitor, moving by
 * links in the same browser tab, must be shown the real page, not the tab's
 * own copy of the fallback.
 *
 *   node scripts/perf/tab-copy-browser.mjs <app origin> <preview database origin>
 *
 * Run against a production build on the preview's stand-in database.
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
    const saved = (await fetch(app + start)).headers.has("x-nextjs-cache");
    if (saved) await database("500");
    await page.goto(app + start, { waitUntil: "networkidle" });
    if (!saved) await database("500");
    await page.waitForTimeout(1500);
    await toFailure(page);
    await failure(page).waitFor({ timeout: 15_000 });
    // "later" outlasts the one time the page asks again by itself.
    if (recovers === "later") await page.waitForTimeout(2500);
    await database("off");
    await page.waitForTimeout(2500);
    await leave(page);
    await page.waitForTimeout(1500);
    await back(page);
    await page.waitForTimeout(2500);
    const shown = (await real(page).isVisible()) && !(await failure(page).isVisible());
    if (!shown) failed++;
    console.log(`${shown ? "ok  " : "FAIL"} ${name}: ${shown ? "the real page is shown" : "STILL the fallback"}`);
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

{
  const page = await browser.newPage();
  await page.goto(`${app}/en-sg/shop`, { waitUntil: "networkidle" });
  let loads = 0;
  page.on("request", (request) => request.resourceType() === "document" && (loads += 1));
  await page.evaluate(() => window.next.router.prefetch("/en-sg/shop/gone-item"));
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const link = document.querySelector('a[href="/en-sg/shop/accessory"]');
    link.addEventListener("click", (event) => { event.preventDefault(); window.next.router.push("/en-sg/shop/gone-item"); }, { once: true, capture: true });
    link.click();
  });
  await noProduct(page).waitFor({ timeout: 15_000 });
  await page.waitForTimeout(4000);
  const quiet = loads === 0 && (await noProduct(page).isVisible());
  if (!quiet) failed++;
  console.log(`${quiet ? "ok  " : "FAIL"} a product that is really gone says so, and the page is not loaded again (${loads} loads)`);
  await page.close();
}
await blip("a product's 404 whose database is back as it opens, with nothing pressed", { ...product404, recovers: "at once", leave: async () => {}, back: async () => {} });

const shopDown = { start: "/en-sg/nope", toFailure: openShop, failure: shopError, real: productCard, back: openShop };
await blip("the shop's error state, left by a link and opened again", { ...shopDown, leave: linkTo("/en-sg") });
await blip("the shop's error state, left by Back and opened again", { ...shopDown, leave: goBack });
await blip("the shop's error state, by its Try again button", { ...shopDown, leave: async () => {}, back: (page) => page.getByRole("button", { name: "Try again" }).click() });

await blip("the shop's error state whose database is back as it opens, with nothing pressed", { ...shopDown, recovers: "at once", leave: async () => {}, back: async () => {} });

await browser.close();
process.exit(failed ? 1 : 0);
