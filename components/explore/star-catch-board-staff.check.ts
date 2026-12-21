import assert from "node:assert/strict";

import type { Browser } from "playwright";

import { signIn } from "./star-catch-board.check";
import { dismissNotice, open, runLive, snapshot, startRound, toCard, type Opts } from "./star-catch-round.check";

const STAFF = "staff@preview.local";

async function staffOnStars(browser: Browser) {
  const opts: Opts = { width: 1440, height: 900, query: "stars=1&hour=22", label: "staff" };
  const { context, page } = await open(browser, opts, (c) => signIn(c, STAFF));
  assert.equal((await context.cookies()).some((c) => c.name === "mp_sc_guest"), false, "Staff arrive with no guest cookie");
  await page.waitForFunction(() => !new URL(location.href).searchParams.has("stars"), null, { timeout: 10_000 });
  const entries = await page.evaluate(() => history.length);
  await dismissNotice(page);
  await toCard(page, opts);
  await startRound(page);
  assert.ok((await context.cookies()).some((c) => c.name === "mp_sc_guest"), "Start set the guest cookie");
  const phases: string[] = [];
  for (let i = 0; i < 25; i += 1) {
    await page.waitForTimeout(200);
    phases.push((await snapshot(page)).phase);
  }
  await page.waitForLoadState("networkidle");
  phases.push((await snapshot(page)).phase);
  assert.ok(phases.every((p) => p === "playing"), `the round goes on after Start set the cookie (${[...new Set(phases)].join(",")})`);
  assert.equal(await page.$('[data-star-catch="claiming"],[data-star-catch="board"]'), null, "no claim and no board opened over the round");
  const at = await page.evaluate(() => ({ href: location.href, entries: history.length }));
  assert.equal(new URL(at.href).searchParams.has("stars"), false, `the parameter stays stripped (${at.href})`);
  assert.equal(at.entries, entries, "no history entry was added");
  console.log(`ok   staff: on ?stars=1 with no guest cookie the parameter is stripped at once; Start set the cookie and the round kept playing for ${phases.length} samples over 5 s with no claim`);
  await context.close();
}

runLive([staffOnStars]).catch((err) => {
  console.error(err);
  process.exit(1);
});
