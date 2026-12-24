/**
 * Drives what brings a visitor back into a configurator, and the modes a guest
 * walk does not reach: a reload on the review step, a cancelled payment, the
 * Continue link (whole, half-done and with a wrong token), a reference photo,
 * the paired build, and Staff assist. Prints one line per case, with no
 * timings, so two builds can be compared with `diff`; exits 1 if a case fails.
 *
 * ONLY runs the cases whose name holds it; name a path, since the cases of one path build on each other. SHOTS is a folder for the maker's screenshots.
 *
 * Usage: node scripts/perf/configurator-returns.mjs <origin> <mobile|desktop> <stand-in database origin>
 * It saves Drafts, so it refuses an app that does not run on that database.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dismissNotice, stepOf, walk } from "./configurator-walk.mjs";
import { mustRunOnStandIn } from "./stand-in.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [origin, profile = "desktop", database] = process.argv.slice(2);
await mustRunOnStandIn(origin, database);
const browser = await chromium.launch();
let failed = 0;

async function visitor(cookies = [], phone = profile === "mobile") {
  const ctx = await browser.newContext(
    phone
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

const reaches = (page, step) =>
  page.waitForFunction((s) => document.querySelector("[data-step]")?.getAttribute("data-step") === s, step, { timeout: 15000 });
const photo = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${profile}-${name}.png` });
};

const only = process.env.ONLY;
async function check(name, run) {
  if (only && !name.includes(only)) return;
  try {
    const said = await run();
    console.log(`ok    ${name}: ${said}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL  ${name}: ${String(e.message).split("\n")[0]} ${/waiting for .*/.exec(String(e.message))?.[0] ?? ""}`.trimEnd());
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
    await reaches(page, "preview");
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
  await reaches(page, "height");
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

/** The scripts a visit downloads only on its way to the review step. */
async function lateScripts(path) {
  const page = await visitor();
  const asked = new Set();
  page.on("request", (r) => r.url().includes("/_next/static/chunks/") && r.url().endsWith(".js") && asked.add(r.url()));
  await open(page, path);
  const first = new Set(asked);
  await walk(page);
  await page.waitForTimeout(1500);
  await page.context().close();
  return new Set([...asked].filter((url) => !first.has(url)));
}

/** The scripts a page asks for by itself, at once and once it is idle. */
async function ownScripts(path) {
  const page = await visitor();
  const asked = new Set();
  page.on("request", (r) => asked.add(r.url()));
  await page.goto(origin + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(8000);
  await page.context().close();
  return asked;
}

async function cutOff(page, late) {
  const network = { down: true, refused: 0 };
  await page.route("**/_next/static/chunks/**", (route) => {
    if (!network.down || !late.has(route.request().url())) return route.continue();
    network.refused += 1;
    return route.abort();
  });
  return network;
}

/** Fills the review step and presses Pay; answers the hold itself, so no Order is made. */
async function pay(page) {
  const holds = [];
  await page.route("**/api/results/hold", (route) => {
    holds.push(route.request().postDataJSON());
    return route.fulfill({ status: 503, json: { error: "Stopped by the lab" } });
  });
  for (const name of ["Satin White", "Natural White Linen", "Camel"]) {
    const choice = page.getByRole("button", { name }).filter({ visible: true }).first();
    if ((await choice.count()) && (await choice.getAttribute("aria-pressed")) !== "true") await choice.click();
  }
  await page.locator("#hold-email").fill("lab-visitor@example.com");
  await page.locator("#hold-phone").fill("87805311");
  await page.locator("#hold-discovery").click();
  await page.getByText("Google", { exact: true }).filter({ visible: true }).last().click();
  await page.locator("#hold-recipient").fill("Lab Visitor");
  await page.locator("#hold-line1").fill("1 Example Street");
  await page.locator("#hold-postal").fill("018956");
  if (await page.locator("#hold-city").count()) await page.locator("#hold-city").fill("Singapore");
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: /^(Pay|Pre-order)$/ }).filter({ visible: true }).last().click({ timeout: 15000 });
  await page.waitForTimeout(2500);
  await page.unroute("**/api/results/hold");
  must(holds.length === 1, `the hold was not asked for: ${JSON.stringify(await page.locator("[data-sonner-toast], .text-destructive").allInnerTexts())}`);
  return holds[0];
}

async function emptyCache(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.clearBrowserCache");
  await cdp.detach();
}

/** What a configurator keeps on the device. */
const device = (page) =>
  page.evaluate(() => {
    const kept = {};
    for (const [where, store] of [["local", localStorage], ["session", sessionStorage]]) {
      for (const key of Object.keys(store)) if (/^(mp_(?!visit)|mbolster_config)/.test(key)) kept[`${where} ${key}`] = store.getItem(key);
    }
    return kept;
  });

const lineIsBack = async (page, network) => {
  network.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
};

for (const [path, key, marker, typed] of [
  ["/en-sg/mp-config", "mp_config_response_id", "mp_hold_cancel_mp-full_v1", "age"],
  ["/en-sg/mp-basic", "mp_basic_response_id", "mp_hold_cancel_mp-basic_v1", "age"],
  ["/en-sg/mbolster-config", "mbolster_config_session_id", "mp_hold_cancel_mbolster_v1", "sleep-position"],
]) {
  let page;
  let late;
  let normal;
  let id;
  const saves = [];
  const reopenCutOff = async () => {
    const before = await device(page);
    const network = await cutOff(page, late);
    await emptyCache(page);
    await page.goto(origin + path, { waitUntil: "load" });
    await page.waitForTimeout(5000);
    must(network.refused > 0, "nothing was cut off");
    must((await stepOf(page)) === "welcome", `on ${await stepOf(page)}`);
    assert.deepEqual(await device(page), before);
    saves.length = 0;
    return network;
  };
  const sameHold = async () => {
    const hold = await pay(page);
    must(hold.responseId === id, `the hold is for ${hold.responseId}, not the kept Result ${id}`);
    assert.deepEqual(hold, normal, "the hold is not the one a normal visit asks for");
    must((await page.evaluate((k) => localStorage.getItem(k), key)) === id, "the device holds another Result");
    clean(page);
  };
  await check(`${path} a normal visit asks for the hold`, async () => {
    late = await lateScripts(path);
    page = await visitor();
    page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/api/mp-config/responses") && saves.push(r.postDataJSON()));
    await open(page, path);
    await walk(page);
    await page.waitForTimeout(2500);
    normal = await pay(page);
    id = await page.evaluate((k) => localStorage.getItem(k), key);
    must(normal.responseId === id, "the hold is for another Result");
    must(await page.evaluate((k) => localStorage.getItem(k), marker), "no choices were kept on the device");
    return `on the device's Result, with ${Object.keys(normal).length} fields`;
  });
  await check(`${path} opened again, its review scripts fail, then arrive before any answer`, async () => {
    const network = await reopenCutOff();
    await lineIsBack(page, network);
    await reaches(page, "preview");
    await page.waitForTimeout(2500);
    await sameHold();
    return "nothing lost, back on the review step, the same hold on the same Result";
  });
  await check(`${path} opened again, its review scripts fail, then arrive after an answer`, async () => {
    const network = await reopenCutOff();
    await walk(page, { until: typed });
    await lineIsBack(page, network);
    await page.waitForTimeout(2500);
    must((await stepOf(page)) === typed, `moved to ${await stepOf(page)}`);
    await walk(page);
    await page.waitForTimeout(2500);
    if (typed === "age") {
      must(saves.some((s) => s.draftEmail), "the name and email step did not save");
      must(saves.some((s) => !s.draftEmail && !s.isFinal), "no autosave");
    }
    must(saves.every((s) => s.id === id), "something was saved to another Result");
    await sameHold();
    return "nothing lost, the visitor stays where they are, the same hold on the same Result";
  });
  await check(`${path} the same while that Result awaits a card`, async () => {
    // A Mbolster has no row until its hold, so the answer is written out whole: the stand-in's would be a 404.
    let asked = 0;
    const awaiting = async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      asked += 1;
      return route.fulfill({ status: 200, json: { response: { id, is_final: true, awaiting_card: true, awaiting_payment: false, waiting_order_id: null } } });
    };
    await page.route(`**/api/mp-config/responses/${id}*`, awaiting);
    const network = await reopenCutOff();
    const start = page.getByRole("button", { name: "Get Started" }).filter({ visible: true });
    must(asked > 0, "the device's Result was not asked about");
    must(await start.isDisabled(), "Get Started can be pressed");
    const notice = page.getByRole("alert").filter({ hasText: "This page couldn't finish loading" });
    must((await notice.count()) === 1, `${await notice.count()} notices`);
    await start.click({ force: true });
    await page.waitForTimeout(1000);
    must((await stepOf(page)) === "welcome", `walked on to ${await stepOf(page)}`);
    await photo(page, `awaits-card${path.replaceAll("/", "-")}`);
    network.down = false;
    await notice.getByRole("button", { name: "Try again" }).click();
    await reaches(page, "preview");
    must((await notice.count()) === 0, "the notice stayed");
    await page.waitForTimeout(2500);
    await sameHold();
    must(saves.length === 0, "answers were saved over the held Result");
    return "no way into the walk, then the review step and the same hold on the same Result, with nothing saved over it";
  });
  await check(`${path} pressed while it is stuck coming back`, async () => {
    const network = await cutOff(page, late);
    await emptyCache(page);
    await page.goto(`${origin}${path}?hold_cancelled=1`, { waitUntil: "load" });
    const notice = page.getByRole("alert").filter({ hasText: "This page couldn't finish loading" });
    await notice.waitFor({ timeout: 15000 });
    const before = await device(page);
    const words = await page.locator("body").innerText();
    const controls = page.getByRole("button").filter({ visible: true, hasNotText: /Try again|Trying/ });
    must((await page.getByRole("button", { name: "Get Started" }).filter({ visible: true }).count()) === 1, "no Get Started to press");
    const pressed = await controls.count();
    for (let i = 0; i < pressed; i += 1) {
      await controls.nth(i).click({ timeout: 5000, force: true });
      await controls.nth(i).press("Enter");
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(1500);
    must(page.url().endsWith("?hold_cancelled=1"), `went to ${page.url()}`);
    must((await page.locator("body").innerText()).replace("Trying…", "Try again") === words, "the page changed");
    assert.deepEqual(await device(page), before);
    clean(page);
    await lineIsBack(page, network);
    await page.getByText("Payment cancelled").first().waitFor({ timeout: 15000 });
    await reaches(page, "preview");
    must((await page.evaluate((k) => localStorage.getItem(k), key)) === id, "the Result changed");
    clean(page);
    await page.unrouteAll({ behavior: "wait" });
    return `${pressed} controls pressed, nothing happened, and it finished once the line was back`;
  });
  await check(`${path} back from a cancelled payment on a line that is down`, async () => {
    const network = await cutOff(page, late);
    await emptyCache(page);
    const at = [];
    page.on("request", (r) => network.down && late.has(r.url()) && at.push(Date.now()));
    await page.goto(`${origin}${path}?hold_cancelled=1`, { waitUntil: "load" });
    const notice = page.getByRole("alert").filter({ hasText: "This page couldn't finish loading" });
    await notice.waitFor({ timeout: 15000 });
    at.length = 0;
    await page.waitForTimeout(20000);
    const cycles = at.filter((t, i) => i === 0 || t - at[i - 1] > 500).length;
    must(cycles <= 3, `${cycles} tries in 20 s`);
    must((await notice.count()) === 1, `${await notice.count()} notices`);
    must(page.url().includes("hold_cancelled=1"), "the return was lost from the address");
    await notice.getByRole("button", { name: "Try again" }).click();
    await notice.getByRole("button", { name: "Try again" }).waitFor({ timeout: 15000 });
    await photo(page, `stuck${path.replaceAll("/", "-")}`);
    network.down = false;
    await notice.getByRole("button", { name: "Try again" }).click();
    await page.getByText("Payment cancelled").first().waitFor({ timeout: 15000 });
    await reaches(page, "preview");
    must((await notice.count()) === 0, "the notice stayed");
    must((await page.evaluate((k) => localStorage.getItem(k), key)) === id, "the Result changed");
    clean(page);
    await page.context().close();
    return "one notice, a few tries, and Try again finishes the return on the same Result";
  });
}

await check("paired build on a line that is down: says so on the page asked for, and leaves nothing behind elsewhere", async () => {
  const late = new Set([...(await lateScripts("/en-sg/mbolster-config")), ...(await lateScripts("/en-sg/mp-config"))]);
  const onPillow = new Set();
  const page = await visitor();
  page.on("response", (r) => onPillow.add(r.url()));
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
  const network = await cutOff(page, new Set([...late].filter((url) => !onPillow.has(url))));
  await press("Next: Mbolster");
  await page.waitForTimeout(700);
  await photo(page, "paired-opening");
  const notice = page.getByRole("alert").filter({ hasText: "This page couldn't finish loading" });
  await notice.waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await photo(page, "paired-stuck");
  must(network.refused > 0, "nothing was cut off");
  must(page.url().includes("mbolster-config?paired=1"), `on ${page.url()}`);
  must((await page.locator("#preview").filter({ visible: true }).count()) === 0, "the message is over the pillow's review");
  await page.evaluate(() => window.next.router.push("/en-sg/faq"));
  await page.waitForURL(/faq/, { timeout: 15000 });
  await page.waitForTimeout(6000);
  must((await notice.count()) === 0, "the notice followed the visitor");
  const refused = network.refused;
  await page.waitForTimeout(20000);
  must(network.refused === refused, `${network.refused - refused} more tries elsewhere`);
  await page.goBack();
  await notice.waitFor({ timeout: 15000 });
  network.down = false;
  await notice.getByRole("button", { name: "Try again" }).click();
  await reaches(page, "height");
  must((await notice.count()) === 0, "the notice stayed");
  clean(page);
  await page.context().close();
  return "one message on the Mbolster's own page, none and no tries elsewhere, and Try again opens it";
});

for (const line of ["down", "hanging"]) await check(`/en-sg/mbolster-config left half-way on a ${line} line says nothing on the home page`, async () => {
  const path = "/en-sg/mbolster-config";
  // The home page keeps trying for what it shares with the review step, and that is its own business.
  const homes = await ownScripts("/en-sg");
  const late = new Set([...(await lateScripts(path))].filter((url) => !homes.has(url)));
  must(late.size > 0, "the review step has no script of its own");
  const page = await visitor([], true);
  await open(page, path);
  await walk(page);
  await page.waitForTimeout(2500);
  must((await device(page))["local mp_hold_cancel_mbolster_v1"], "no choices were kept on the device");
  let asked = 0;
  await page.route("**/_next/static/chunks/**", (route) => {
    if (!late.has(route.request().url())) return route.continue();
    asked += 1;
    return line === "down" ? route.abort() : undefined;
  });
  await emptyCache(page);
  await page.goto(origin + path, { waitUntil: "commit" });
  await page.getByRole("button", { name: "Get Started" }).filter({ visible: true }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(12000);
  must(asked > 0, "nothing was cut off");
  await walk(page, { until: "height" });
  await page.locator('input[placeholder^="e.g."]').first().fill("67");
  await page.getByRole("button", { name: "Close" }).filter({ visible: true }).last().click();
  await page.getByRole("dialog").getByRole("button", { name: "Exit" }).click();
  // A script that hangs keeps the page's load event from coming, on the home page too.
  await page.waitForURL((url) => !url.pathname.includes("mbolster-config"), { timeout: 15000, waitUntil: "commit" });
  // A try that was under way when the visitor left still asks for each file twice.
  let askedBefore = null;
  const leftAt = Date.now();
  while (Date.now() - leftAt < 18000) {
    if (askedBefore === null && Date.now() - leftAt > 1500) askedBefore = asked;
    must((await page.getByText("Couldn't load the next step").count()) === 0, "the home page was told that the next step failed");
    await page.waitForTimeout(200);
  }
  must(asked === askedBefore, `${asked - askedBefore} more tries on the home page`);
  clean(page);
  await page.context().close();
  return "no message and no more tries in 18 s";
});

await check("paired build in the tab where an earlier Mbolster press failed: Continue still reaches the review", async () => {
  const late = await lateScripts("/en-sg/mbolster-config");
  const page = await visitor([], true);
  await page.route("**/api/shop/customize*", async (route) => {
    const answer = await route.fetch();
    const body = await answer.json();
    if (body.recommendation_record && body.pillow_product) {
      body.recommendation_record.flowRoute = { targetFlow: "mbolster", reason: "You sleep holding a bolster" };
    }
    await route.fulfill({ response: answer, json: body });
  });
  const press = (name) => page.getByRole("button", { name }).filter({ visible: true }).last().click({ timeout: 15000 });
  const network = await cutOff(page, late);
  await open(page, "/en-sg/mbolster-config");
  await page.evaluate(() => (window.__sameTab = true));
  await walk(page, { until: "recommendation" });
  await press("Continue");
  await page.getByText("Couldn't load the next step").first().waitFor({ timeout: 15000 });
  await press("Close");
  await page.getByRole("dialog").getByRole("button", { name: "Exit" }).click();
  await page.waitForURL((url) => !url.pathname.includes("mbolster-config"), { timeout: 15000 });
  network.down = false;
  await page.evaluate(() => window.next.router.push("/en-sg/mp-config"));
  await reaches(page, "welcome");
  await walk(page, { usesBolster: true });
  await page.waitForTimeout(2000);
  await press("Satin White");
  await press("Natural White Linen");
  await press("Next: Mbolster");
  await page.waitForURL(/mbolster-config\?paired=1/, { timeout: 15000 });
  await reaches(page, "height");
  await page.locator('input[placeholder^="e.g."]').first().fill("67");
  await press("Continue");
  await reaches(page, "preview");
  must(await page.evaluate(() => window.__sameTab === true), "the page was loaded anew, so nothing was left over to test");
  clean(page);
  await page.context().close();
  return "from the height to the Mbolster's review, in one tab";
});

await check("/en-sg/mbolster-config on a slow line: Continue waits 12 s without a word, then goes on", async () => {
  const late = await lateScripts("/en-sg/mbolster-config");
  const page = await visitor();
  await page.route("**/_next/static/chunks/**", async (route) => {
    if (late.has(route.request().url())) await new Promise((resolve) => setTimeout(resolve, 12000));
    await route.continue();
  });
  await open(page, "/en-sg/mbolster-config");
  await walk(page, { until: "recommendation" });
  const pressedAt = Date.now();
  await page.getByRole("button", { name: "Continue" }).filter({ visible: true }).last().click();
  let toasts = 0;
  while ((await stepOf(page)) !== "preview" && Date.now() - pressedAt < 30000) {
    toasts += await page.locator("[data-sonner-toast]").filter({ hasText: "Couldn't load" }).count();
    await page.waitForTimeout(250);
  }
  must((await stepOf(page)) === "preview", `on ${await stepOf(page)}`);
  must(Date.now() - pressedAt > 8000, "it was not slow");
  must(toasts === 0, "it was told that the download failed");
  clean(page);
  await page.context().close();
  return "no message, then the review step";
});

for (const [path, lastStep, backTo] of [
  ["/en-sg/mp-config", "neck-length", "head-to-back"],
  ["/en-sg/mbolster-config", "recommendation", "sleep-position"],
]) await check(`${path} on a line that is down: every Continue says so once, one Back goes back`, async () => {
  const late = await lateScripts(path);
  const page = await visitor();
  const network = await cutOff(page, late);
  await open(page, path);
  await walk(page, { until: lastStep });
  const press = (name) => page.getByRole("button", { name }).filter({ visible: true }).last().click();
  const notices = () => page.evaluate(() => window.__told.length);
  await page.evaluate(() => {
    window.__told = [];
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const node of addedNodes) {
        if (node.nodeType === 1 && node.matches("[data-sonner-toaster], [data-sonner-toast]")) {
          const toasts = node.matches("[data-sonner-toast]") ? [node] : node.querySelectorAll("[data-sonner-toast]");
          for (const toast of toasts) window.__told.push(toast.textContent);
        }
      }
    }).observe(document.body, { subtree: true, childList: true });
  });
  for (const count of [1, 2, 3]) {
    if (lastStep === "neck-length") await page.locator('input[inputmode="decimal"]').first().fill("4");
    await press("Continue");
    await page.waitForFunction((n) => window.__told.length >= n, count, { timeout: 8000 });
    await page.waitForTimeout(1500);
    must((await notices()) === count, `${await notices()} notices after ${count} presses`);
    must((await stepOf(page)) === lastStep, `on ${await stepOf(page)}`);
  }
  await press("Back");
  await page.waitForTimeout(800);
  must((await stepOf(page)) === backTo, `one Back: on ${await stepOf(page)}`);
  network.down = false;
  await walk(page);
  clean(page);
  await page.context().close();
  return "3 presses, 3 notices, one Back, then the review step";
});

await check("/en-sg/mbolster-config Back while the review scripts are still on their way", async () => {
  const late = await lateScripts("/en-sg/mbolster-config");
  const page = await visitor();
  let letThrough;
  const through = new Promise((resolve) => (letThrough = resolve));
  await page.route("**/_next/static/chunks/**", async (route) => {
    if (late.has(route.request().url())) await through;
    await route.continue();
  });
  await open(page, "/en-sg/mbolster-config");
  await walk(page, { until: "recommendation" });
  await page.getByRole("button", { name: "Continue" }).filter({ visible: true }).last().click();
  await page.waitForTimeout(500);
  must((await stepOf(page)) === "recommendation", `on ${await stepOf(page)}`);
  await page.getByRole("button", { name: "Back" }).filter({ visible: true }).last().click();
  await page.waitForTimeout(800);
  must((await stepOf(page)) === "sleep-position", `one Back: on ${await stepOf(page)}`);
  letThrough();
  await page.waitForTimeout(1500);
  must((await stepOf(page)) === "sleep-position", "it jumped forward when they arrived");
  await walk(page);
  clean(page);
  await page.context().close();
  return "one Back goes back, and the scripts arriving move nothing";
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
  await reaches(page, "preview");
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

{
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
