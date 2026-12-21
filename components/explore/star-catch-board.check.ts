import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { pathToFileURL } from "node:url";

import type { Browser, BrowserContext, Page } from "playwright";

import { dismissNotice, open, play, result, runLive, shot, startRound, toCard, waitForStart, type Opts } from "./star-catch-round.check";

const APP = new URL(process.env.EXPLORE_URL ?? "http://localhost:3100/en-sg/explore");
const DB = process.env.PREVIEW_SUPABASE_URL ?? `http://127.0.0.1:${process.env.PREVIEW_SUPABASE_PORT ?? "54329"}`;
const ORDINAL = /would be (\d+)(st|nd|rd|th) this week/;

export const letters = (count: number) => Array.from({ length: count }, () => String.fromCharCode(97 + randomInt(0, 26))).join("");

export async function newCustomer(fullName: string | null): Promise<string> {
  const email = `sc-check-${letters(10)}@preview.local`;
  const res = await fetch(`${DB}/auth/v1/admin/users`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, user_metadata: fullName ? { full_name: fullName } : {} }),
  });
  assert.ok(res.ok, `the preview made a sign-in for ${email}`);
  return email;
}

export async function signIn(context: BrowserContext, email: string) {
  const res = await fetch(`${DB}/__preview/session?email=${encodeURIComponent(email)}`);
  assert.ok(res.ok, `the preview gave a session for ${email}`);
  const value = `base64-${Buffer.from(JSON.stringify(await res.json())).toString("base64url")}`;
  const key = `sb-${new URL(DB).hostname.split(".")[0]}-auth-token`;
  const chunks = value.length <= 3180 ? [[key, value]] : value.match(/.{1,3180}/g)!.map((v, i) => [`${key}.${i}`, v]);
  await context.addCookies(chunks.map(([name, v]) => ({ name, value: v, domain: APP.hostname, path: "/", sameSite: "Lax" as const })));
}

export async function stage(page: Page, name: string, timeout = 30_000) {
  await page.waitForSelector(`[data-star-catch="${name}"]`, { timeout });
}

export async function boardRows(page: Page) {
  await page.waitForFunction(() => document.querySelector("[data-part=rows],[data-part=empty]") && !document.querySelector("[data-part=board-body][aria-busy]"), null, { timeout: 30_000 });
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-row]")].map((r) => ({
      rank: Number(r.dataset.row),
      name: r.querySelector("[data-name]")?.textContent ?? "",
      text: r.textContent ?? "",
      you: r.hasAttribute("data-you"),
    })),
  );
}

export async function boardOnCard(page: Page, firstTime = false) {
  await waitForStart(page);
  if (firstTime) {
    assert.equal(await page.$('[data-star-catch-card] [data-action="board"]'), null, "a browser that has not played has no Leaderboard on the card, so the check opens the board through the dev hook");
    await page.evaluate(() => (window as unknown as { __starCatch: { round: { board(open: boolean): void } } }).__starCatch.round.board(true));
  } else {
    await page.click('[data-star-catch-card] [data-action="board"]');
  }
  await stage(page, "board");
}

export async function boardFromCard(page: Page, opts: Opts, firstTime = false) {
  await toCard(page, opts);
  await boardOnCard(page, firstTime);
  return boardRows(page);
}

export async function boardEverywhere(page: Page, opts: Opts, onCard = false, firstTime = false) {
  if (onCard) {
    await boardOnCard(page, firstTime);
  } else {
    await boardFromCard(page, opts, firstTime);
  }
  const read = async (tab: string) => {
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForFunction((tab) => document.querySelector("[role=tab][data-state=active]")?.textContent === tab, tab, { timeout: 10_000 });
    await boardRows(page);
    return (await page.textContent('[data-star-catch="board"]')) ?? "";
  };
  const all = await read("All time");
  const week = await read("This week");
  await closeDialog(page);
  return { week, all };
}

export async function closeDialog(page: Page) {
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-star-catch]"), null, { timeout: 10_000 });
  await page.waitForTimeout(700);
}

async function guestToBoard(browser: Browser) {
  const opts: Opts = { width: 1440, height: 900, label: "board" };
  const name = `Wren${letters(6)}`;
  const email = await newCustomer(`${name} Okafor`);
  const shown = `${name} O.`;
  const { context, page, cdp } = await open(browser, opts);
  await dismissNotice(page);
  await toCard(page, opts);
  await startRound(page);
  await play(page, cdp, opts);
  const total = await result(page);
  const guest = await page.textContent('[data-star-catch="result"] [data-part=guest]');
  const would = ORDINAL.exec(guest ?? "");
  assert.ok(would, `the guest's result says where the round would be (${guest})`);
  assert.ok(total > 0, "the round scored");
  await shot(page, opts, "c2");
  await page.fill('[data-star-catch="result"] input[type=email]', email);
  await page.click('[data-star-catch="result"] button:has-text("Email me a sign-in code")');
  await page.fill('[data-star-catch="result"] input[inputmode=numeric]', "123456");
  await page.click('[data-star-catch="result"] button:has-text("Verify code")');
  await page.waitForURL((u) => u.searchParams.get("stars") === "1", { timeout: 60_000 });
  const entries = await page.evaluate(() => history.length);
  await page.waitForFunction(
    (text) => document.querySelector('[data-star-catch="result"] [data-part=eyebrow]')?.textContent === text,
    "Your stardust is on the leaderboard",
    { timeout: 60_000 },
  );
  await page.waitForLoadState("networkidle");
  const settled = await page.evaluate(() => ({ href: location.href, entries: history.length }));
  await page.waitForTimeout(2000);
  const later = await page.evaluate(() => ({ href: location.href, entries: history.length }));
  const url = new URL(later.href);
  assert.equal(url.pathname, APP.pathname, "the sign-in returns to /explore");
  for (const at of [settled, later]) {
    assert.equal(new URL(at.href).searchParams.has("stars"), false, `the stars parameter is gone from the address bar after the claim, and stays gone (${at.href})`);
    assert.equal(at.entries, entries, `stripping the parameter added no history entry (${entries} on the return, ${at.entries} after)`);
  }
  assert.equal(await page.textContent("[data-part=eyebrow]"), "Your stardust is on the leaderboard", "C3 is still open 2 s after the network settled");
  assert.equal(await page.textContent("[data-part=eyebrow]"), "Your stardust is on the leaderboard", "C3 after the claim");
  const placedTotal = Number(await page.getAttribute('[data-star-catch="result"] [data-total]', "data-total"));
  assert.equal(placedTotal, total, "C3 shows the guest round's total");
  await page.click('[data-star-catch="result"] [data-action="board"]');
  await stage(page, "board");
  const rows = await boardRows(page);
  const mine = rows.find((r) => r.you);
  assert.ok(mine, `the board marks the signed-in Customer's row (${JSON.stringify(rows)})`);
  assert.equal(mine.name, shown, "under the Customer's name");
  assert.ok(mine.text.includes("(You)"), `with (You): ${mine.text}`);
  assert.ok(mine.text.endsWith(total.toLocaleString("en-SG")), `with that round's total ${total}: ${mine.text}`);
  console.log(
    `ok   guest round of ${total} stardust ("would be ${would[1]}${would[2]}"), signed in through the form as ${shown}; back on ${url.pathname} with no stars parameter; C3, then the board shows ${mine.rank}. ${mine.text}`,
  );
  await context.close();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runLive([guestToBoard]).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

