/**
 * Drives the saved public pages in a real browser: what the address holds
 * (sort, search, question, variant) still works on a page that is saved
 * without it, by full load and by moving inside the site, and no page logs a
 * hydration error. With the database's address it also slows the database down
 * and expects a skeleton wherever a visitor still waits for one.
 *
 *   node scripts/perf/static-pages-browser.mjs <origin> [preview database origin]
 *
 * Run against a production build on the preview's stand-in database.
 */
import { createRequire } from "node:module";
import { signedInCookies } from "./preview-session.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const origin = process.argv[2] ?? "http://localhost:3210";
const db = process.argv[3];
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
  check([...after].sort().join() === [...before].sort().join(), "shop: no product is lost by choosing a sort", after.join(", "));
  await page.goBack();
  await page.waitForTimeout(1500);
  check((await names(page)).join() === before.join(), "shop: Back restores the first order");
});

let newestFirst = [];
await visit("/en-sg/shop", async (page) => {
  newestFirst = await names(page);
});
await visit("/en-sg/shop?sort=title", async (page) => {
  const got = await names(page);
  check(got.length > 2 && got.join() === [...got].sort().join() && got.join() !== newestFirst.join(), "shop: a sorted address lists the products in that order, not the saved page's", got.join(", "));
});
await visit("/en-sg/shop?sort=price-asc", async (page) => {
  const got = await names(page);
  check(got.length > 2 && got.join() === [...newestFirst].reverse().join(), "shop: ?sort=price-asc gives another order (the menu sends price_asc, which sorts nothing: a known bug, so this proves the address is read, not the menu's price sort)", got.join(", "));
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

/**
 * Every read takes a second longer. `go` is done on the page that is open, and
 * a skeleton must show before `ready` does.
 */
async function waitsWithSkeleton(name, start, go, ready) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  // A visitor who clicks before the page behind the link was fetched ahead of time.
  await page.route("**/*", (route) => (route.request().headers()["next-router-prefetch"] ? route.abort() : route.continue()));
  try {
    if (start) await page.goto(origin + start, { waitUntil: "load" });
    if (start) await page.waitForTimeout(1500);
    await fetch(`${db}/__preview/fail?mode=slow`);
    const began = Date.now();
    const went = go(page);
    const skeleton = page.locator("main .animate-pulse, .animate-pulse.aspect-square, .animate-pulse.aspect-video").locator("visible=true").first();
    await skeleton.waitFor({ timeout: 25_000 });
    const seen = Date.now() - began;
    const early = !(await ready(page).first().isVisible());
    await went;
    await ready(page).first().waitFor({ timeout: 40_000 });
    await skeleton.waitFor({ state: "detached", timeout: 10_000 });
    check(early, `skeleton: ${name}`, `seen after ${seen} ms, the page after ${Date.now() - began} ms`);
  } catch (e) {
    check(false, `skeleton: ${name}`, e.message.split("\n")[0]);
  } finally {
    await fetch(`${db}/__preview/fail?mode=off`);
    await ctx.close();
  }
}

/** A filter changed on the page itself: what was on screen stays, with no skeleton, until the new results are in. */
async function keepsWhatIsShown(name, start, changes, ...kept) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  try {
    await page.goto(origin + start, { waitUntil: "load" });
    await page.waitForTimeout(1500);
    for (const [change, go, address] of changes) {
      await fetch(`${db}/__preview/fail?mode=slow`);
      await go(page);
      const began = Date.now();
      let looks = 0;
      const gone = [];
      while (Date.now() - began < 25_000 && !(await page.evaluate((a) => location.search.includes(a), address))) {
        const pulsing = await page.locator("main .animate-pulse, .container .animate-pulse, .animate-pulse.aspect-square, .animate-pulse.aspect-video").locator("visible=true").count();
        const missing = (await Promise.all(kept.map((of) => of(page).first().isVisible()))).includes(false);
        const landed = await page.evaluate((a) => location.search.includes(a), address);
        if (!landed && (pulsing || missing)) gone.push(pulsing ? "a skeleton" : "nothing");
        looks += 1;
        await page.waitForTimeout(100);
      }
      const took = Date.now() - began;
      await fetch(`${db}/__preview/fail?mode=off`);
      await page.waitForTimeout(500);
      const pulsingAfter = await page.locator(".animate-pulse.aspect-square, .animate-pulse.aspect-video").locator("visible=true").count();
      check(took < 25_000 && looks > 3 && gone.length === 0 && pulsingAfter === 0, `filter on ${name}: ${change} keeps what is shown until the new results are in`, `${looks} looks in ${took} ms${gone.length ? `, ${gone.length} of them showed ${gone[0]}` : ""}`);
    }
  } catch (e) {
    check(false, `filter on ${name}`, e.message.split("\n")[0]);
  } finally {
    await fetch(`${db}/__preview/fail?mode=off`);
    await ctx.close();
  }
}

if (db) {
  const rest = (path, init) => fetch(`${db}/rest/v1/${path}`, { headers: { "content-type": "application/json", prefer: "return=representation" }, ...init }).then((r) => r.json());
  const [like] = await rest("products?slug=eq.accessory");
  const [variant] = await rest(`product_variants?product_id=eq.${like.id}`);
  const slug = `skeleton-${Date.now().toString(36)}`;
  const id = crypto.randomUUID();
  await rest("products", { method: "POST", body: JSON.stringify({ ...like, id, slug, tags: ["new"] }) });
  await rest("product_variants", { method: "POST", body: JSON.stringify({ ...variant, id: crypto.randomUUID(), product_id: id, sku: slug }) });

  const card = (page) => page.locator('a[href="/en-sg/shop/accessory"]');
  const pick = (page, option) => sortMenu(page).click().then(() => page.getByRole("menuitem", { name: option }).click());
  const cookie = (await signedInCookies(db, "owner@preview.local")).map((c) => `${c.name}=${c.value}`).join("; ");
  const staffSave = async (path, body) => {
    const res = await fetch(`${origin}${path}`, { method: "PATCH", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  };
  const [post] = await rest("blog_posts?slug=eq.how-to-choose-the-best-pillow-in-singapore");
  const savePost = () => staffSave(`/api/blogs/${post.id}`, { author: post.author });
  const results = (page) => page.getByText(/\d+ Results/);

  await waitsWithSkeleton("following a link to a product nobody has opened", "/en-sg/shop?sort=title", (page) => page.locator(`a[href="/en-sg/shop/${slug}"]`).first().click(), (page) => page.locator('h1:visible'));
  await staffSave(`/api/shop/products/${like.id}`, { content: like.content });
  await waitsWithSkeleton("following a link to the shop just after a product was saved", "/en-sg/shop/accessory", (page) => page.locator('main a[href="/en-sg/shop"], nav a[href="/en-sg/shop"]').first().click(), card);
  const count = (page) => page.getByText(/^\d+ products?$/);
  const search = (page, text) => page.getByPlaceholder("Search products...").fill(text).then(() => page.keyboard.press("Enter"));
  await keepsWhatIsShown("the shop", "/en-sg/shop", [
    ["the first sort", (page) => pick(page, "Price: Low to High"), "sort=price_asc"],
    ["the second sort", (page) => pick(page, "Newest"), "sort=newest"],
    ["a search", (page) => search(page, "slope"), "search=slope"],
  ], card, count);
  await keepsWhatIsShown("the shop, searched first", "/en-sg/shop", [["the first search", (page) => search(page, "slope"), "search=slope"]], card, count);
  const article = (page) => page.locator("main article, article");
  await keepsWhatIsShown("the blog", "/en-sg/blog", [
    ["the first search", async (page) => { await savePost(); await page.getByPlaceholder("Search articles...").pressSequentially("pillow"); }, "q=pillow"],
    ["a label", async (page) => { await savePost(); await page.getByRole("button", { name: "Sleep Health", exact: true }).click(); }, "label=Sleep"],
  ], article);
  await keepsWhatIsShown("the blog, by a label first", "/en-sg/blog", [["the first label", async (page) => { await savePost(); await page.getByRole("button", { name: "Sleep Health", exact: true }).click(); }, "label=Sleep"]], article);
  await savePost();
  await waitsWithSkeleton("opening a filtered blog address", null, (page) => page.goto(`${origin}/en-sg/blog?label=Pillow%20Guide`), results);
  await waitsWithSkeleton("opening a filtered shop address", null, (page) => page.goto(`${origin}/en-sg/shop?sort=title`), card);
  // The product itself is read before anything is sent, so the skeleton shows only for as long as the rest takes.
  const html = await (await fetch(`${origin}/en-sg/shop/accessory?variant=${variant.id}`)).text();
  const skeletonAt = html.search(/aspect-square w-full animate-pulse/);
  check(skeletonAt > 0 && skeletonAt < html.indexOf("<h1"), "skeleton: a Google Shopping link to one variant is sent its skeleton ahead of the product");

  for (const table of ["product_variants?product_id", "products?id"]) await rest(`${table}=eq.${id}`, { method: "DELETE" });
  await staffSave(`/api/shop/products/${like.id}`, { content: like.content });
}

await browser.close();
process.exit(failed ? 1 : 0);
