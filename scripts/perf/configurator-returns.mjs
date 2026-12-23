/**
 * Drives what brings a visitor back into a configurator, and the modes a guest
 * walk does not reach: a reload on the review step, a cancelled payment, the
 * Continue link (whole, half-done and with a wrong token), a reference photo,
 * the paired build, and Staff assist. Prints one line per case, with no
 * timings, so two builds can be compared with `diff`; exits 1 if a case fails.
 *
 * ONLY runs the cases whose name holds it. SHOTS is a folder for the maker's screenshots.
 *
 * Usage: node scripts/perf/configurator-returns.mjs <origin> <mobile|desktop> <stand-in database origin>
 * Lab builds only: it saves Drafts.
 */
import { createRequire } from "node:module";
import { dismissNotice, stepOf, walk } from "./configurator-walk.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [origin, profile = "desktop", database] = process.argv.slice(2);
const browser = await chromium.launch();
let failed = 0;

async function visitor(cookies = []) {
  const ctx = await browser.newContext(
    profile === "mobile"
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 900 } },
  );
  if (cookies.length) await ctx.addCookies(cookies);
  const page = await ctx.newPage();
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(e.message.slice(0, 200)));
  return page;
}

async function open(page, path) {
  await page.goto(origin + path, { waitUntil: "load" });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await dismissNotice(page);
}

const session = (page, key) => page.evaluate((k) => ({ id: localStorage.getItem(k), token: localStorage.getItem(k.replace(/response_id$/, "response_token")) }), key);
const shows = async (page, text) => (await page.locator("body").innerText()).includes(text);

const only = process.env.ONLY;
async function check(name, run) {
  if (only && !name.includes(only)) return;
  try {
    const said = await run();
    console.log(`ok    ${name}: ${said}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL  ${name}: ${String(e.message).split("\n")[0]}`);
  }
}
const must = (truth, what) => {
  if (!truth) throw new Error(what);
};
const clean = (page) => must(page.problems.length === 0, `page errors: ${page.problems.join(" | ")}`);

for (const [path, key] of [
  ["/en-sg/mp-config", "mp_config_response_id"],
  ["/en-sg/mp-basic", "mp_basic_response_id"],
]) {
  const page = await visitor();
  let draft;
  await check(`${path} guest reaches the review step`, async () => {
    await open(page, path);
    const seen = await walk(page);
    await page.waitForTimeout(2500);
    draft = await session(page, key);
    must(draft.id && draft.token, `no Draft on the device (${JSON.stringify(draft)})`);
    clean(page);
    return seen.join(" > ");
  });
  await check(`${path} reload keeps the review step`, async () => {
    await open(page, path);
    must((await stepOf(page)) === "preview", `on ${await stepOf(page)}`);
    must(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("mp_hold_cancel"))), "stored choices gone");
    clean(page);
    return "preview";
  });
  await check(`${path} cancelled payment`, async () => {
    await page.goto(`${origin}${path}?hold_cancelled=1`);
    await page.getByText("Payment cancelled").first().waitFor({ timeout: 15000 });
    must((await stepOf(page)) === "preview", `on ${await stepOf(page)}`);
    must(!page.url().includes("hold_cancelled"), "the query was left in the address");
    must((await session(page, key)).id === draft.id, "the Result changed");
    clean(page);
    return "preview, notice shown, same Result";
  });
  await check(`${path} Continue link, all answered`, async () => {
    const other = await visitor();
    await open(other, `${path}?draft=${draft.id}&token=${draft.token}`);
    must((await stepOf(other)) === "preview", `on ${await stepOf(other)}`);
    must((await session(other, key)).id === draft.id, "another Result");
    must(!other.url().includes("token="), "the token was left in the address");
    clean(other);
    await other.context().close();
    return "preview, same Result";
  });
  await check(`${path} Continue link, wrong token`, async () => {
    const other = await visitor();
    await open(other, `${path}?draft=${draft.id}&token=00000000-0000-4000-8000-000000000000`);
    must((await stepOf(other)) === "welcome", `on ${await stepOf(other)}`);
    must((await session(other, key)).id !== draft.id, "it opened the Draft");
    await other.context().close();
    return "welcome, Draft not opened";
  });
  await check(`${path} Continue link, half done`, async () => {
    const first = await visitor();
    await open(first, path);
    await walk(first, { until: "health" });
    await first.waitForTimeout(2500);
    const half = await session(first, key);
    const other = await visitor();
    await open(other, `${path}?draft=${half.id}&token=${half.token}`);
    const at = await stepOf(other);
    must(at === "health", `on ${at}`);
    await walk(other);
    clean(other);
    await first.context().close();
    await other.context().close();
    return "health, then on to preview";
  });
  await page.context().close();
}

await check("/en-sg/mp-config a reference photo", async () => {
  const page = await visitor();
  await open(page, "/en-sg/mp-config");
  await walk(page, { until: "photos" });
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 300 } });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Take or choose photo" }).first().click(),
  ]);
  await chooser.setFiles({ name: "front.png", mimeType: "image/png", buffer: png });
  await page.waitForTimeout(3000);
  const shown = await page.locator('img[src^="data:image"], img[src^="blob:"]').count();
  const names = (await page.getByRole("button").filter({ visible: true }).allInnerTexts()).filter((t) => /photo|remove|retake/i.test(t));
  clean(page);
  await page.context().close();
  return `${shown} photo shown; buttons ${JSON.stringify(names)}`;
});

await check("paired build, out to the Mbolster and back to the review", async () => {
  const page = await visitor();
  await page.route("**/api/shop/customize*", async (route) => {
    const answer = await route.fetch();
    const body = await answer.json();
    if (body.recommendation_record && body.pillow_product) {
      body.recommendation_record.flowRoute = { targetFlow: "mbolster", reason: "You sleep holding a bolster" };
    }
    await route.fulfill({ response: answer, json: body });
  });
  const press = (name) => page.getByRole("button", { name }).filter({ visible: true }).first().click({ timeout: 15000 });
  await open(page, "/en-sg/mp-config");
  await walk(page, { usesBolster: true });
  await page.waitForTimeout(2000);
  await press("Satin White");
  await press("Natural White Linen");
  await press("Next: Mbolster");
  await page.waitForURL(/mbolster-config\?paired=1/, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector("[data-step]")?.getAttribute("data-step") === "height", null, { timeout: 15000 });
  await walk(page);
  await page.waitForTimeout(1500);
  const first = page.locator("[data-buy-flow-stage]");
  must((await first.count()) > 0, "no Mbolster preview");
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const afterReload = await stepOf(page);
  if (afterReload === "height") await walk(page);
  await page.waitForTimeout(1500);
  const choices = page.getByRole("button", { name: /^Camel|^Slate/i }).filter({ visible: true });
  if (await choices.count()) await choices.first().click();
  await press("Add Mbolster");
  await page.waitForURL(/mp-config/, { timeout: 15000 });
  await page.locator("#preview").waitFor({ state: "attached", timeout: 15000 });
  await page.waitForTimeout(2500);
  const order = (await page.locator("ol[aria-label='Your order']").first().innerText()).replace(/\s+/g, " ");
  const buttons = (await page.getByRole("button").filter({ visible: true }).allInnerTexts()).map((t) => (t ?? "").trim());
  must(buttons.includes("Review order"), `not on the details step: ${JSON.stringify(buttons)}`);
  clean(page);
  await page.context().close();
  return `after a reload on ${afterReload}; back on details; ${order}`;
});

await check("/en-sg/mbolster-config review step after its scripts fail to download", async () => {
  const page = await visitor();
  await open(page, "/en-sg/mbolster-config");
  await page.route("**/_next/static/chunks/**", (route) => route.abort());
  await walk(page, { until: "recommendation" });
  await page.getByRole("button", { name: "Continue" }).filter({ visible: true }).last().click();
  await page.waitForTimeout(4000);
  const held = await stepOf(page);
  if (held === "recommendation") {
    must(await shows(page, "Couldn't load the next step"), "stuck without a word");
    await page.unroute("**/_next/static/chunks/**");
    await page.getByRole("button", { name: "Continue" }).filter({ visible: true }).last().click();
  }
  await page.locator("#preview").waitFor({ state: "attached", timeout: 8000 });
  await page.waitForTimeout(1000);
  must((await page.locator("[data-buy-flow-stage]").count()) > 0, "no review step");
  await page.context().close();
  return "arrives once the connection is back";
});

await check("/en-sg/mbolster-config reload and cancelled payment", async () => {
  const page = await visitor();
  await open(page, "/en-sg/mbolster-config");
  const seen = await walk(page);
  await page.waitForTimeout(1500);
  await open(page, "/en-sg/mbolster-config");
  must((await stepOf(page)) === "preview", `reload: on ${await stepOf(page)}`);
  await page.goto(`${origin}/en-sg/mbolster-config?hold_cancelled=1`);
  await page.getByText("Payment cancelled").first().waitFor({ timeout: 15000 });
  must((await stepOf(page)) === "preview", `cancelled: on ${await stepOf(page)}`);
  clean(page);
  await page.context().close();
  return seen.join(" > ");
});

await check("/en-sg/mbolster-config Learn more opens, closes and gives focus back", async () => {
  const page = await visitor();
  await open(page, "/en-sg/mbolster-config");
  const link = page.getByRole("link", { name: /^Learn more/ }).filter({ visible: true }).last();
  await link.click();
  await page.getByRole("dialog").waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  const questions = await page.getByRole("dialog").locator("[data-slot=accordion-trigger]").count();
  must(page.url().endsWith("/mbolster-config"), "it left the page");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: 5000 });
  const back = await link.evaluate((el) => el === document.activeElement);
  must(back, "focus did not go back to the link");
  clean(page);
  await page.context().close();
  return `${questions} questions`;
});

await check("/en-sg/mp-maker from the first question into the cart", async () => {
  const page = await visitor();
  await open(page, "/en-sg/mp-maker");
  const drawn = await page.locator("canvas").count();
  must(drawn === (profile === "mobile" ? 0 : 2), `${drawn} backdrop canvases`);
  const press = (name) => page.getByRole("button", { name }).filter({ visible: true }).first().click({ timeout: 15000 });
  const photograph = async (name) => {
    if (!process.env.SHOTS) return;
    await page.evaluate(() => {
      scrollTo(0, 0);
      document.activeElement?.blur();
    });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${process.env.SHOTS}/${profile}-${name}.png`, animations: "disabled" });
  };
  await photograph("questions");
  for (const answer of [/^Side/, /^Average/, /^Medium$/]) await press(answer);
  await press("Get My Recommendation");
  await page.getByRole("heading", { name: /^Size / }).waitFor({ timeout: 15000 });
  await photograph("recommendation");
  await press("Continue to Customize");
  await press("Natural White Linen");
  await photograph("customise");
  await press("Review & Add to Cart");
  await page.getByRole("button", { name: "Add to Cart" }).first().waitFor({ timeout: 15000 });
  await photograph("summary");
  await press("Add to Cart");
  await page.waitForFunction(() => /Mpillow/i.test(Object.values(localStorage).join(" ")) || !location.pathname.endsWith("/mp-maker"), null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const where = new URL(page.url()).pathname;
  const notices = await page.locator("[data-sonner-toast]").allInnerTexts();
  clean(page);
  await page.context().close();
  return `${drawn} backdrop canvases; ends on ${where} ${JSON.stringify(notices)}`;
});

if (database) {
  const user = await (await fetch(`${database}/__preview/session?email=owner%40preview.local`)).json();
  const value = `base64-${Buffer.from(JSON.stringify(user)).toString("base64url")}`;
  const parts = value.length <= 3180 ? [["", value]] : value.match(/.{1,3180}/g).map((v, i) => [`.${i}`, v]);
  const cookies = parts.map(([suffix, v]) => ({ name: `sb-127-auth-token${suffix}`, value: v, url: origin }));
  for (const path of ["/en-sg/mp-config", "/en-sg/mbolster-config"]) {
    await check(`${path} Staff assist`, async () => {
      const page = await visitor(cookies);
      await open(page, path);
      await walk(page);
      await page.waitForTimeout(3000);
      const tools = [...new Set((await page.getByRole("button").filter({ visible: true }).allInnerTexts()).map((t) => (t ?? "").split("\n")[0].trim()).filter(Boolean))];
      const xray = await page.locator("[data-xray-section-dock]").count();
      must(xray > 0, "no section editor");
      clean(page);
      await page.context().close();
      return `section editor; ${JSON.stringify(tools)}`;
    });
  }
}

await browser.close();
process.exit(failed ? 1 : 0);
