/**
 * What Staff see of their own edit without leaving the browser tab: opens a
 * public page, goes to the Admin Panel by a link inside the site, saves a
 * change there through the app's own API, and comes back by a link. The page
 * must show the change, as it did when every visit was rendered.
 *
 *   node scripts/perf/staff-edit-browser.mjs <app origin> <preview database origin>
 *
 * Run against a production build on the preview's stand-in database: it writes.
 */
import { createRequire } from "node:module";
import { signedInCookies } from "./preview-session.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const [app, db] = process.argv.slice(2);
if (![app, db].every((u) => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(u ?? ""))) {
  console.error("usage: staff-edit-browser.mjs http://localhost:<app port> http://127.0.0.1:<db port> (local only: it writes)");
  process.exit(2);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.addCookies((await signedInCookies(db, "owner@preview.local")).map((c) => ({ ...c, url: app })));
const page = await context.newPage();

/** Click a link the page itself has, so the router moves without loading the site again. */
const follow = async (link, path) => {
  await link.first().click();
  await page.waitForFunction((to) => location.pathname === to, path, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
};
const menu = (name) => page.getByRole("button", { name, exact: true });

const [product] = await (await fetch(`${db}/rest/v1/products?select=id,content&slug=eq.accessory`)).json();
const mark = `Edited${Date.now().toString(36)}`;
const content = Object.fromEntries(Object.entries(product.content).map(([lang, c]) => [lang, { ...c, title: `${mark} ${c.title}` }]));

let failed = 0;
const check = (ok, line) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
};
const cards = () => page.locator('a[href="/en-sg/shop/accessory"]').first().waitFor();

await page.goto(`${app}/en-sg/shop`, { waitUntil: "networkidle" });
await cards();
await page.evaluate(() => (window.sameTab = true));

await menu("Menu").click();
await follow(page.locator('a[href="/en-sg/settings"]:visible'), "/en-sg/settings");
const saved = await page.evaluate(
  async ([id, body]) => (await fetch(`/api/shop/products/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).status,
  [product.id, { content }],
);
check(saved === 200, `a product title saved in the Admin Panel (${saved})`);

await follow(page.locator('a[href="/en-sg"]:visible'), "/en-sg");
await follow(page.locator('a[href="/en-sg/shop"]:visible'), "/en-sg/shop");
await cards();
check(await page.evaluate(() => window.sameTab === true), "the whole way was by links inside the site, in one tab");
check((await page.locator("body").innerText()).includes(mark), "the shop shows the new title when Staff come back to it");

await browser.close();
process.exit(failed ? 1 : 0);
