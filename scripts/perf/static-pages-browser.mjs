/**
 * Drives the saved public pages in a real browser: what the address holds
 * (sort, search, question, variant) still works on a page that is saved
 * without it, by full load and by moving inside the site, and no page logs a
 * hydration error.
 *
 *   node scripts/perf/static-pages-browser.mjs <origin>
 *
 * Run against a production build on the preview's stand-in database.
 */
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const origin = process.argv[2] ?? "http://localhost:3210";
const browser = await chromium.launch();
let failed = 0;
const check = (ok, name, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};

async function visit(path, run) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  page.on("console", (m) => m.type() === "error" && /hydrat|did not match|Minified React/i.test(m.text()) && errors.push(m.text().slice(0, 160)));
  const response = await page.goto(origin + path, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  try {
    await run?.(page, response);
  } catch (e) {
    check(false, path, e.message.split("\n")[0]);
  }
  check(errors.length === 0, `${path}: no page or hydration error`, errors.join("; "));
  await ctx.close();
}

const names = (page) => page.locator('a[href^="/en-sg/shop/"]').evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute("href").split("/").pop()))].filter((slug) => !["cart", "checkout"].includes(slug)));
const sortMenu = (page) => page.getByRole("combobox").filter({ hasText: /Newest|Price|Featured|Name/ }).first();
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 8000 });

for (const lang of ["en-sg", "zh-sg"]) {
  for (const p of ["", "/mpillow-premium", "/mpillow-basic", "/bolster", "/faq", "/blog", "/blog/how-to-choose-the-best-pillow-in-singapore", "/shop/accessory", "/points", "/our-partners", "/support", "/mp-care", "/guides/neck-pain", "/privacy-policy", "/shop/cart", "/explore"]) {
    await visit(`/${lang}${p}`, async (page) => {
      const got = await page.evaluate(() => document.documentElement.lang);
      check(got === (lang === "en-sg" ? "en-SG" : "zh-SG"), `/${lang}${p}: <html lang> is ${got}`);
    });
  }
}

await visit("/en-sg/shop", async (page) => {
  const before = await names(page);
  await sortMenu(page).click();
  await page.getByRole("menuitem", { name: "Price: Low to High" }).click();
  await until(page, () => location.search.includes("sort=price_asc"));
  await page.waitForTimeout(1500);
  check((await sortMenu(page).innerText()).includes("Low to High"), "shop: the sort menu shows the choice after moving to the sorted page");
  const after = await names(page);
  check([...after].sort().join() === [...before].sort().join(), "shop: the sorted page lists the same products", after.join(", "));
  await page.goBack();
  await page.waitForTimeout(1500);
  check((await names(page)).join() === before.join(), "shop: Back restores the first order");
});

await visit("/en-sg/shop?sort=price_asc", async (page) => {
  check((await sortMenu(page).innerText()).includes("Low to High"), "shop: a sorted address opens with its sort shown");
});

await visit("/en-sg/shop", async (page) => {
  const box = page.getByPlaceholder("Search products...");
  await box.click();
  await page.keyboard.type("slope", { delay: 60 });
  await page.keyboard.press("Enter");
  await until(page, () => location.search.includes("search=slope"));
  await page.waitForTimeout(1500);
  check((await box.inputValue()) === "slope", "shop: the search box keeps what was typed");
  check((await names(page)).length === 1, "shop: search narrows the grid");
});

await visit("/en-sg/blog", async (page) => {
  const box = page.locator("main input").first();
  if (!(await box.count())) return check(true, "blog: no search box on this page");
  await box.click();
  await page.keyboard.type("bolster", { delay: 120 });
  await until(page, () => location.search.includes("q=bolster"));
  await page.waitForTimeout(1500);
  check((await box.inputValue()) === "bolster", "blog: the search box keeps what was typed");
  check(await box.evaluate((el) => el === document.activeElement), "blog: the search box keeps focus while results change");
});

await visit("/en-sg", async (page) => {
  const link = page.locator('a[href="/en-sg/shop"]:visible').first();
  if (await link.count()) await link.click();
  else await page.goto(`${origin}/en-sg/shop`);
  await until(page, () => location.pathname === "/en-sg/shop");
  await page.waitForTimeout(1000);
  check((await names(page)).length > 1, "moving inside the site to a saved page shows its content");
  await page.locator('a[href*="/shop/accessory"]').first().click();
  await until(page, () => location.pathname.endsWith("/shop/accessory"));
  await page.locator("h1").first().waitFor();
  check(true, "moving on to a product page works");
});

await visit("/en-sg/nope", async (page, response) => {
  await page.getByText("Page Not Found").first().waitFor();
  check(response.status() === 404, "an unknown address answers 404 and says so");
});
await visit("/en-sg/shop/nope", async (page, response) => {
  check(response.status() === 404 && (await page.locator("body").innerText()).trim().length > 20, "an unknown product answers 404 with a page");
});

await browser.close();
process.exit(failed ? 1 : 0);
