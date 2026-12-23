// Screenshots of the running preview: signs in as a fixture user, opens each
// page at desktop and phone width, waits for it to settle, saves a PNG, and
// reports what went wrong on the way (HTTP errors, page errors, console
// errors, server errors, tables the page read that have no sample rows).
// Exits 1 when a page failed, so a broken page is never mistaken for a picture.
//
// Called by `preview shoot`; its options are the `--` flags read below.

import { createRequire } from "node:module";
import { mkdirSync, readFileSync, statSync, writeFileSync, existsSync, openSync, readSync, closeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..", "..", "..", "..");
const require = createRequire(join(repo, "package.json"));

function loadPlaywright() {
  for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
    try {
      return require(name);
    } catch {
      // try the next one
    }
  }
  try {
    return createRequire(import.meta.url)("playwright");
  } catch {
    console.error("Playwright is not installed here. Run `npm i -g playwright && npx playwright install chromium`, then try again.");
    process.exit(2);
  }
}

// ---------------------------------------------------------------- options --

const argv = process.argv.slice(2);
const opt = { paths: [], clicks: [], cookies: [], desktop: true, phone: true, fullPage: true, keepOverlays: false, dark: false, signedOut: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const next = () => argv[++i];
  if (a === "--out") opt.out = next();
  else if (a === "--as") opt.as = next();
  else if (a === "--signed-out") opt.signedOut = true;
  else if (a === "--cookie") {
    const m = /^([\w-]+)=(.*)$/.exec(next() ?? "");
    if (!m) {
      console.error("--cookie takes NAME=VALUE, e.g. --cookie mp_sc_guest=<key>");
      process.exit(2);
    }
    opt.cookies.push([m[1], m[2]]);
  }
  else if (a === "--desktop") opt.phone = false;
  else if (a === "--phone") opt.desktop = false;
  else if (a === "--width") {
    opt.width = Number(next());
    if (!Number.isInteger(opt.width) || opt.width < 320) {
      console.error("--width takes a desktop width in pixels, e.g. --width 2560");
      process.exit(2);
    }
  }
  else if (a === "--height") {
    opt.height = Number(next());
    if (!Number.isInteger(opt.height) || opt.height < 320) {
      console.error("--height takes a desktop height in pixels, e.g. --height 800");
      process.exit(2);
    }
  }
  else if (a === "--scale") {
    opt.scale = Number(next());
    if (!(opt.scale >= 1 && opt.scale <= 3)) {
      console.error("--scale takes the desktop device scale factor, 1 to 3");
      process.exit(2);
    }
  }
  else if (a === "--hide-dock") opt.hideDock = true;
  else if (a === "--reset-each") opt.resetEach = true;
  else if (a === "--wait-for") opt.waitFor = next();
  else if (a === "--click") opt.clicks.push(next());
  else if (a === "--element") opt.element = next();
  else if (a === "--name") opt.name = next();
  else if (a === "--viewport-only") opt.fullPage = false;
  else if (a === "--keep-overlays") opt.keepOverlays = true;
  else if (a === "--dark") opt.dark = true;
  else if (a === "--plan") opt.plan = JSON.parse(readFileSync(next(), "utf8"));
  else if (a.startsWith("--")) {
    console.error(`unknown option ${a}`);
    process.exit(2);
  } else opt.paths.push(a);
}

// `--desktop --phone` asks for both.
if (!opt.desktop && !opt.phone) opt.desktop = opt.phone = true;

const appUrl = process.env.PREVIEW_APP_URL ?? "http://localhost:3100";
const supabaseUrl = process.env.PREVIEW_SUPABASE_URL ?? "http://127.0.0.1:54329";
const nextLog = process.env.PREVIEW_NEXT_LOG;
const stateDir = process.env.PREVIEW_STATE_DIR ?? join(repo, ".preview");
const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
const outDir = resolve(opt.out ?? join(stateDir, "shots", stamp));
mkdirSync(outDir, { recursive: true });

const shots = opt.plan
  ? opt.plan.map((s) => ({ clicks: [], ...s }))
  : opt.paths.map((path) => ({ path, name: opt.name, waitFor: opt.waitFor, clicks: opt.clicks, element: opt.element }));
if (shots.length === 0) {
  console.error("Name at least one page, e.g. `preview shoot /settings/analytics`.");
  process.exit(2);
}

const LOCALES = ["en-sg", "zh-sg", "en-US", "zh-CN"];
function pageUrl(path) {
  if (/^https?:\/\//.test(path)) return path;
  const p = path.startsWith("/") ? path : `/${path}`;
  const first = p.split("/")[1]?.split("?")[0];
  // /api, /auth (the sign-in callback and confirm page) and /dev (the email preview) have no locale, as in proxy.ts.
  const localized =
    LOCALES.includes(first) || /^\/(api|auth|dev)\//.test(p) ? p : `/en-sg${p === "/" ? "" : p}`;
  return appUrl + localized;
}

function fileBase(shot) {
  if (shot.name) return shot.name;
  const u = new URL(pageUrl(shot.path));
  const parts = u.pathname.split("/").filter((x) => x && !LOCALES.includes(x));
  const query = [...u.searchParams.values()].join("-");
  return [...parts, query].filter(Boolean).join("-").replace(/[^\w-]+/g, "-") || "home";
}

// ------------------------------------------------------------- the session --

async function sessionCookies() {
  if (opt.signedOut) return [];
  const res = await fetch(`${supabaseUrl}/__preview/session${opt.as ? `?email=${encodeURIComponent(opt.as)}` : ""}`);
  if (!res.ok) {
    console.error(`No fixture user ${opt.as}: add one to a fixture's users.`);
    process.exit(2);
  }
  const session = await res.json();
  // @supabase/ssr's default cookie: sb-<first label of the Supabase host>-auth-token, base64url, chunked past 3180.
  const key = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const chunks = value.length <= 3180 ? [[key, value]] : value.match(/.{1,3180}/g).map((v, i) => [`${key}.${i}`, v]);
  const host = new URL(appUrl).hostname;
  return chunks.map(([name, v]) => ({ name, value: v, domain: host, path: "/", sameSite: "Lax", httpOnly: false, secure: false }));
}

// ----------------------------------------------------------------- driving --

function readNewLog(from) {
  if (!nextLog || !existsSync(nextLog)) return { text: "", end: from };
  const size = statSync(nextLog).size;
  if (size <= from) return { text: "", end: size };
  const fd = openSync(nextLog, "r");
  const buf = Buffer.alloc(size - from);
  readSync(fd, buf, 0, buf.length, from);
  closeSync(fd);
  return { text: buf.toString(), end: size };
}

const logSize = () => (nextLog && existsSync(nextLog) ? statSync(nextLog).size : 0);
// Dev-server noise that says nothing about the page.
const NOISE = /WebSocket|webpack-hmr|realtime\/v1|Download the React DevTools|\[Fast Refresh\]|favicon|net::ERR_ABORTED|\[HMR\]/i;

async function settle(page) {
  // Requests in flight, not counting sockets and event streams that never end.
  await page
    .waitForFunction(() => window.__previewInflight === 0 && Date.now() - window.__previewLastChange > 800, null, { timeout: 60_000, polling: 200 })
    .catch(() => {});
  await page
    .waitForFunction(() => !document.querySelector("main .animate-pulse, main [data-slot=skeleton], [aria-busy=true]"), null, { timeout: 60_000 })
    .catch(() => {});
  await page.waitForTimeout(1200);
}

const TRACK_INFLIGHT = () => {
  window.__previewInflight = 0;
  window.__previewLastChange = Date.now();
  const bump = (d) => {
    window.__previewInflight += d;
    window.__previewLastChange = Date.now();
  };
  const f = window.fetch;
  window.fetch = function (...a) {
    bump(1);
    return f.apply(this, a).finally(() => bump(-1));
  };
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...a) {
    bump(1);
    this.addEventListener("loadend", () => bump(-1), { once: true });
    return send.apply(this, a);
  };
};

async function hideOverlays(page) {
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  // The app's own switch for a screen with no dock (globals.css).
  if (opt.hideDock) await page.evaluate(() => document.body.classList.add("dock-hidden"));
  if (opt.keepOverlays || !opt.fullPage) return;
  // A fixed bar (the dock) lands in the middle of a full-page capture; hide it there.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.position !== "fixed") continue;
      const r = el.getBoundingClientRect();
      if (r.top > innerHeight - 200 && r.height < 200) el.style.visibility = "hidden";
    }
  });
}

/** Next's dev overlay holds the error a page threw while rendering. */
async function overlayError(page) {
  return page.evaluate(() => {
    const root = document.querySelector("nextjs-portal")?.shadowRoot;
    if (!root) return null;
    const dialog = root.querySelector("[data-nextjs-dialog], [data-nextjs-dialog-content]");
    if (dialog) return dialog.textContent.replace(/\s+/g, " ").trim().slice(0, 400);
    const badge = root.querySelector("[data-issues-count], [data-nextjs-toast-errors]");
    const n = badge ? Number(badge.textContent.replace(/\D+/g, "")) : 0;
    return n > 0 ? `${n} issue(s) in the Next.js dev overlay` : null;
  });
}


/** What a `--click` name means on this page. */
async function clickTarget(page, c) {
  // A visible tab named exactly this wins over earlier text that only contains
  // it: on a product page "Reviews" is the tab, not "4.5 (2 reviews)" above it.
  // An icon-only button has no text, so its accessible name comes last,
  // named exactly first: a clickable row (role=button) carries its
  // buttons' names too, so "Result actions" would otherwise click the row.
  // A checkbox (a grid card's "Select <name>") after that, then a radio named
  // exactly this (a day chip labelled "Wednesday" that shows "Wed").
  const tab = page.getByRole("tab", { name: c, exact: true }).filter({ visible: true });
  const text = page.getByText(c, { exact: false }).filter({ visible: true });
  const namedButton = page.getByRole("button", { name: c, exact: true }).filter({ visible: true });
  const button = page.getByRole("button", { name: c }).filter({ visible: true });
  const checkbox = page.getByRole("checkbox", { name: c, exact: true }).filter({ visible: true });
  const radio = page.getByRole("radio", { name: c, exact: true }).filter({ visible: true });
  return (await tab.count())
    ? tab.first()
    : (await text.count())
      ? text.first()
      : (await namedButton.count())
        ? namedButton.first()
        : (await button.count())
          ? button.first()
          : (await checkbox.count())
            ? checkbox.first()
            : (await radio.count())
              ? radio.first()
              : text.first();
}

/**
 * The one element a plan's mark names, most exact reading first: `css:<selector>`,
 * a tab, a button or link named exactly this, a field by its placeholder or label,
 * text that is exactly this, then text that contains it. Null when nothing visible matches.
 */
async function markTarget(page, name) {
  if (name.startsWith("css:")) {
    const el = page.locator(name.slice(4)).filter({ visible: true });
    return (await el.count()) ? el.first() : null;
  }
  const tries = [
    page.getByRole("tab", { name, exact: true }),
    page.getByRole("button", { name, exact: true }),
    page.getByRole("link", { name, exact: true }),
    page.getByPlaceholder(name, { exact: true }),
    page.getByLabel(name, { exact: true }),
    page.getByRole("combobox", { name, exact: true }),
    page.getByText(name, { exact: true }),
    page.getByRole("button", { name }),
    page.getByText(name, { exact: false }),
  ];
  for (const t of tries) {
    const el = t.filter({ visible: true });
    if (await el.count()) return el.first();
  }
  return null;
}

/** The part of the window a plan's `crop` selector covers, or the whole window. */
async function shotArea(page, crop) {
  const vp = page.viewportSize();
  const whole = { x: 0, y: 0, width: vp.width, height: vp.height };
  if (!crop) return whole;
  const box = await page.locator(crop).filter({ visible: true }).first().boundingBox();
  if (!box) throw new Error(`nothing visible matches crop ${crop}`);
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));
  const width = Math.min(vp.width, Math.ceil(box.x + box.width)) - x;
  const height = Math.min(vp.height, Math.ceil(box.y + box.height)) - y;
  if (width < 1 || height < 1) throw new Error(`crop ${crop} is outside the window`);
  // A short page leaves the rest of the window blank: end the shot a little
  // below the last thing that shows, so the picture is of the page, not of
  // the space under it.
  const used = await page.locator(crop).filter({ visible: true }).first().evaluate((root, top) => {
    let bottom = top;
    for (const el of root.querySelectorAll("*")) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const tag = el.tagName.toLowerCase();
      if (!own && !["img", "svg", "input", "textarea", "button", "canvas", "video", "iframe", "select"].includes(tag)) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || cs.position === "fixed") continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
  }, y);
  const trimmed = Math.min(height, Math.max(Math.ceil(used - y) + 32, Math.min(height, 240)));
  return { x, y, width, height: trimmed };
}

/**
 * A fingerprint of what the shot shows that survives the clock moving on: the
 * visible elements in the area with their text, row, height and colours, where
 * digits and month and weekday names are masked. Two shots of an unchanged
 * screen on different days match; a new button, a renamed label, a card moved
 * up or down or a new colour does not.
 */
const SIGNATURE = (area) => {
  const mask = (t) =>
    t
      .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/gi, "@")
      .replace(/\b(am|pm|today|yesterday|tomorrow)\b/gi, "@")
      .replace(/\d+/g, "#");
  const round = (n) => Math.round(n / 4) * 4;
  const lines = [];
  const walk = (el) => {
    if (el.tagName === "NEXTJS-PORTAL" || el.tagName === "SCRIPT" || el.tagName === "STYLE") return;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return;
    const r = el.getBoundingClientRect();
    const inside = r.width > 0 && r.height > 0 && r.right > area.x && r.bottom > area.y && r.left < area.x + area.width && r.top < area.y + area.height;
    const tag = el.tagName.toLowerCase();
    // Only what can be seen counts: the page under an open dialog is in the
    // window but not in the picture, and its clock line moves by the minute.
    const shown = () => {
      const x = (Math.max(r.left, area.x) + Math.min(r.right, area.x + area.width)) / 2;
      const y = (Math.max(r.top, area.y) + Math.min(r.bottom, area.y + area.height)) / 2;
      const hit = document.elementFromPoint(x, y);
      return !hit || el.contains(hit) || hit.contains(el);
    };
    if (inside && shown()) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).filter(Boolean).join(" ");
      const text = mask(own || (tag === "input" || tag === "textarea" ? el.placeholder || "" : ""));
      const painted = cs.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(cs.borderTopWidth) > 0;
      if (text || painted || tag === "img" || tag === "svg" || tag === "button" || tag === "input") {
        // Where it sits down the page and how tall it is, not where across:
        // a label beside a count or a date shifts sideways as that text
        // changes length, on a screen nobody touched.
        // Only the part of it inside the picture: a list that is longer below
        // the fold is the same picture.
        const top = Math.max(r.top, area.y);
        const bottom = Math.min(r.bottom, area.y + area.height);
        const place = [round(top - area.y), round(bottom - top)];
        const src = tag === "img" ? (el.currentSrc || el.src || "").split("?")[0].split("/").pop() : "";
        lines.push([tag, text, place.join(","), cs.color, cs.backgroundColor, cs.fontSize, cs.fontWeight, src].join("|"));
      }
    }
    if (tag === "svg") return;
    for (const child of el.children) walk(child);
  };
  walk(document.body);
  let h = 0x811c9dc5;
  const all = lines.join("\n");
  for (let i = 0; i < all.length; i++) {
    h ^= all.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return { sig: `${lines.length}-${h.toString(16).padStart(8, "0")}`, lines };
};

const { chromium } = loadPlaywright();
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const viewports = [
  ...(opt.desktop ? [[opt.width ? `desktop-${opt.width}` : "desktop", { viewport: { width: opt.width ?? 1440, height: opt.height ?? 900 }, deviceScaleFactor: opt.scale ?? 1 }]] : []),
  ...(opt.phone ? [["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]] : []),
];
const sessionJar = await sessionCookies();
const cookies = [
  ...sessionJar,
  ...opt.cookies.map(([name, value]) => ({ name, value, domain: new URL(appUrl).hostname, path: "/", sameSite: "Lax", httpOnly: true, secure: false })),
];
const notesBefore = (await (await fetch(`${supabaseUrl}/__preview/notes`)).json()).length;
const results = [];

for (const [vname, vopts] of viewports) {
  const ctx = await browser.newContext({ ...vopts, timezoneId: "Asia/Singapore", locale: "en-SG", colorScheme: opt.dark ? "dark" : "light" });
  if (cookies.length) await ctx.addCookies(cookies);
  await ctx.addInitScript(TRACK_INFLIGHT);
  for (const shot of shots) {
    const page = await ctx.newPage();
    // A plan entry may ask for its own width: a page whose layout sits on the
    // edge of wrapping at the usual width is shot with room to spare.
    if (Number.isInteger(shot.width) && shot.width >= 320) await page.setViewportSize({ width: shot.width, height: vopts.viewport.height });
    const problems = [];
    page.on("pageerror", (e) => problems.push(`page error: ${String(e.message ?? e).slice(0, 300)}`));
    page.on("console", (m) => m.type() === "error" && !NOISE.test(m.text()) && problems.push(`console: ${m.text().slice(0, 300)}`));
    page.on("response", (r) => {
      const u = r.url();
      if (r.status() >= 500 && u.startsWith(appUrl)) problems.push(`HTTP ${r.status()} from ${u.slice(appUrl.length)}`);
    });
    const logFrom = logSize();
    const url = pageUrl(shot.path);
    const file = join(outDir, `${fileBase(shot)}-${vname}.png`);
    let status = null;
    let area = null;
    let marks;
    let sig;
    try {
      // --reset-each: every shot starts from the fixtures as written, so a
      // shot does not depend on what the ones before it clicked or saved.
      if (opt.resetEach) await fetch(`${supabaseUrl}/__preview/reset`, { method: "POST" }).catch(() => {});
      const res = await page.goto(url, { waitUntil: "load", timeout: 300_000 });
      status = res?.status() ?? null;
      await settle(page);
      for (const c of shot.clicks ?? []) {
        const filling = /^fill:(.+?)=(.*)$/s.exec(c);
        if (filling) {
          const [, field, value] = filling;
          await page.getByLabel(field, { exact: true }).filter({ visible: true }).first().fill(value, { timeout: 15_000 });
          await page.waitForTimeout(600);
          await settle(page);
          continue;
        }
        const target = await clickTarget(page, c);
        await target.click({ timeout: 15_000 });
        await settle(page);
      }
      if (shot.waitFor) await page.getByText(shot.waitFor, { exact: false }).first().waitFor({ timeout: 60_000 });
      const overlay = await overlayError(page);
      if (overlay) problems.push(`Next.js error overlay: ${overlay}`);
      await hideOverlays(page);
      if (shot.crop || shot.marks) {
        // A plan's shot of one part of the window, with where each named thing sits in it.
        // Stop what moves first (a pulsing dot, a fade half way through): the
        // fingerprint reads sizes and colours, and would differ from one run
        // to the next on a screen nobody changed.
        await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" });
        // The pointer rests where the last click was, and lights up whatever
        // ends up under it.
        await page.mouse.move(1, 1);
        await page.waitForTimeout(200);
        area = await shotArea(page, shot.crop);
        marks = [];
        for (const name of shot.marks ?? []) {
          const box = await (await markTarget(page, name))?.boundingBox();
          const seen = box && box.x + box.width > area.x && box.y + box.height > area.y && box.x < area.x + area.width && box.y < area.y + area.height;
          if (!seen) problems.push(`mark not on the shot: ${name}`);
          marks.push(seen ? { x: (box.x - area.x) / area.width, y: (box.y - area.y) / area.height, w: box.width / area.width, h: box.height / area.height } : null);
        }
        const print = await page.evaluate(SIGNATURE, area);
        sig = print.sig;
        // PREVIEW_SIG_LINES=1 keeps what the fingerprint was made of beside the
        // picture, to diff two runs when a shot is called changed and looks the same.
        if (process.env.PREVIEW_SIG_LINES) writeFileSync(file.replace(/\.png$/, ".sig.txt"), `${print.lines.join("\n")}\n`);
        await page.screenshot({ path: file, clip: area });
      } else if (shot.element) await page.locator(shot.element).first().screenshot({ path: file });
      else {
        // An email drawn in a sandboxed `srcdoc` frame (the Email funnel's cards, the
        // Start panel's thumbnails) runs in its own process, and a full-page shot leaves
        // it blank below the fold. Only on a page with such a frame is the window made as
        // tall as the page for the shot (up to 16,000 px); every other page, video and
        // embed frames included, is shot as before, so its vh-sized parts are unchanged.
        const vp = page.viewportSize();
        const framed = opt.fullPage && vp && (await page.locator("main iframe[srcdoc]").count()) > 0;
        if (framed) {
          const height = await page.evaluate(() => document.documentElement.scrollHeight);
          await page.setViewportSize({ width: vp.width, height: Math.min(height, 16_000) });
          await page.waitForTimeout(800);
          await page.screenshot({ path: file });
          await page.setViewportSize(vp);
        } else await page.screenshot({ path: file, fullPage: opt.fullPage });
      }
    } catch (err) {
      problems.push(`could not take the shot: ${String(err.message ?? err).split("\n")[0]}`);
    }
    const finalUrl = page.url();
    if (status && status >= 400) problems.unshift(`HTTP ${status} for the page`);
    if (sessionJar.length && /\/account\/login/.test(finalUrl) && !/\/account\/login/.test(url)) {
      problems.unshift(`redirected to sign-in (${finalUrl.slice(appUrl.length)}): the session was not accepted`);
    }
    const serverErrors = readNewLog(logFrom)
      .text.split("\n")
      .filter((l) => /⨯|Error:|error:/i.test(l) && !NOISE.test(l))
      .map((l) => l.replace(/\x1b\[[0-9;]*m/g, "").trim())
      .filter(Boolean);
    for (const l of [...new Set(serverErrors)].slice(0, 6)) problems.push(`server: ${l.slice(0, 300)}`);
    const saved = existsSync(file);
    results.push({
      page: shot.path,
      ...(shot.name ? { name: shot.name } : {}),
      viewport: vname,
      file: saved ? file : null,
      finalUrl: finalUrl.slice(appUrl.length),
      ...(area ? { size: { w: area.width, h: area.height }, marks, sig } : {}),
      problems: [...new Set(problems)],
    });
    await page.close();
  }
  await ctx.close();
}
await browser.close();

const notes = (await (await fetch(`${supabaseUrl}/__preview/notes`)).json()).slice(notesBefore);
writeFileSync(join(outDir, "report.json"), JSON.stringify({ results, notes }, null, 2));

let failed = 0;
for (const r of results) {
  const bad = r.problems.length > 0 || !r.file;
  if (bad) failed++;
  console.log(`${bad ? "PROBLEM" : "ok     "} ${r.viewport.padEnd(7)} ${r.page}  ->  ${r.file ?? "(no screenshot)"}`);
  for (const p of r.problems) console.log(`          ${p}`);
}
if (notes.length) {
  console.log("\nThe fake database noticed (add sample rows or an rpc stand-in in a fixture if the page needs them):");
  for (const n of notes) console.log(`  - ${n}`);
}
if (results.some((r) => r.file)) writeFileSync(join(stateDir, "last-shot"), `${new Date().toISOString()}\n${outDir}\n`);
console.log(`\nScreenshots in ${outDir}`);
process.exit(failed ? 1 : 0);
