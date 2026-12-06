import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import type { Browser, Page } from "playwright";

const APP = process.env.PREVIEW_APP_URL ?? "http://localhost:3100";
const DB = process.env.PREVIEW_SUPABASE_URL ?? "http://127.0.0.1:54329";
const BUILDER = `${APP}/en-sg/settings/page-builder`;
const CUSTOM_ROWS = ["text-image", "shop-cta", "tiktok"];
const { chromium } = createRequire(path.resolve("package.json"))("playwright") as typeof import("playwright");

async function sessionCookies() {
  const res = await fetch(`${DB}/__preview/session`);
  assert.ok(res.ok, "the preview's fake Supabase is running (.claude/skills/preview/preview start)");
  const key = `sb-${new URL(DB).hostname.split(".")[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(await res.json())).toString("base64url")}`;
  const chunks = value.length <= 3180 ? [[key, value]] : value.match(/.{1,3180}/g)!.map((v, i) => [`${key}.${i}`, v]);
  const domain = new URL(APP).hostname;
  return chunks.map(([name, v]) => ({ name: name!, value: v!, domain, path: "/", sameSite: "Lax" as const }));
}

async function open(browser: Browser, width: number, phone = false) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, isMobile: phone, hasTouch: phone });
  await ctx.addCookies(await sessionCookies());
  const page = await ctx.newPage();
  page.on("dialog", (d) => {
    void d.dismiss();
    assert.fail(`a native ${d.type()}() opened: "${d.message()}"`);
  });
  await page.goto(BUILDER, { waitUntil: "load" });
  await page.waitForSelector('[data-section-row="hero"]', { timeout: 120_000 });
  return page;
}

type Fit = { slug: string; problem: string };

function measure(page: Page, customRows: string[], checkRemove: boolean) {
  return page.evaluate(
    ([custom, remove]) => {
      const problems: Fit[] = [];
      for (const row of document.querySelectorAll<HTMLElement>("[data-section-row]")) {
        const slug = row.dataset.sectionRow!;
        const column = row.parentElement!.closest("aside") ?? document.documentElement;
        const bounds = column.getBoundingClientRect();
        for (const el of [row, ...row.querySelectorAll<HTMLElement>("*")]) {
          if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== "visible") {
            problems.push({ slug, problem: `"${el.textContent?.trim()}" is cut off (${el.clientWidth}px of ${el.scrollWidth}px)` });
          }
          const r = el.getBoundingClientRect();
          if (r.width > 0 && (r.right > bounds.right + 0.5 || r.left < bounds.left - 0.5)) {
            problems.push({ slug, problem: `${el.tagName.toLowerCase()} "${el.getAttribute("aria-label") ?? el.textContent?.trim()}" sits outside its column` });
          }
        }
        if (remove && custom.includes(slug)) {
          const bin = row.querySelector<HTMLElement>('button[aria-label^="Remove "]');
          const r = bin?.getBoundingClientRect();
          if (!bin || !r || r.width === 0 || getComputedStyle(bin).visibility === "hidden") {
            problems.push({ slug, problem: "no visible Remove button" });
          }
        }
      }
      return problems;
    },
    [customRows, checkRemove] as const,
  ) as Promise<Fit[]>;
}

async function fits(browser: Browser) {
  for (const width of [1024, 1280, 1440, 1600, 1920]) {
    const page = await open(browser, width);
    const problems = await measure(page, CUSTOM_ROWS, true);
    assert.deepEqual(problems, [], `at ${width}px every row fits its column, names in full, Remove in reach`);
    console.log(`ok   ${width}px: every row fits, every name in full, Remove on each custom row`);
    await page.context().close();
  }
  const phone = await open(browser, 390, true);
  assert.deepEqual(await measure(phone, CUSTOM_ROWS, false), [], "on a phone every row fits");
  console.log("ok   390px phone: every row fits, every name in full");
  await phone.context().close();
}

async function removes(browser: Browser) {
  const page = await open(browser, 1440);
  const inspector = page.locator("[data-page-builder-shell] > aside").last();

  await page.locator('[data-section-row="hero"]').getByRole("button", { name: /^Hero/ }).click();
  await inspector.getByText("Built-in sections can't be removed").waitFor();
  assert.equal(await inspector.getByRole("button", { name: "Remove section" }).count(), 0, "a built-in offers no Remove");
  console.log("ok   built-in: no Remove, says to hide it instead");

  await page.locator('[data-section-row="text-image"]').getByRole("button", { name: /^Text Image/ }).click();
  await inspector.getByRole("button", { name: "Remove section" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText('Remove "Text Image"?').waitFor();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(await page.locator('[data-section-row="text-image"]').count(), 1, "Cancel keeps the section");

  await page.locator('[data-section-row="text-image"]').getByRole("button", { name: "Remove Text Image" }).click();
  await dialog.getByRole("button", { name: "Remove section" }).click();
  await page.locator('[data-section-row="text-image"]').waitFor({ state: "detached" });
  await page.getByText("Section removed. Publish to apply.").waitFor();
  console.log("ok   custom: Remove section in the inspector and on the row, confirmed in a dialog, gone from the list");
  await page.context().close();
}

async function main() {
  await fetch(`${DB}/__preview/reset`, { method: "POST" });
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  try {
    await fits(browser);
    await removes(browser);
  } finally {
    await browser.close();
    await fetch(`${DB}/__preview/reset`, { method: "POST" });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
