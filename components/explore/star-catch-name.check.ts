import assert from "node:assert/strict";

import type { Browser } from "playwright";

import { boardEverywhere, boardRows, letters, newCustomer, signIn, stage } from "./star-catch-board.check";
import { dismissNotice, open, play, runLive, startRound, toCard, type Opts } from "./star-catch-round.check";

async function namelessToBoard(browser: Browser) {
  const opts: Opts = { width: 1440, height: 900, label: "name" };
  const email = await newCustomer(null);
  const first = `Tam${letters(6)}`;
  const shown = `${first} Q.`;
  const t0 = Date.now();
  const lap = (what: string) => console.log(`note ${what} at ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const [me, other] = await Promise.all([open(browser, opts, (c) => signIn(c, email)), open(browser, { ...opts, label: "other" })]);
  const { page } = me;
  lap("page open");
  await dismissNotice(page);
  await dismissNotice(other.page);
  await toCard(page, opts);
  await startRound(page);
  await play(page, me.cdp, opts);
  await stage(page, "name", 40_000);
  lap("round over");
  assert.equal(await page.textContent('[data-star-catch="name"] [data-slot=dialog-title]'), "What name goes on the leaderboard?", "the name step follows the round");
  await page.click('[data-star-catch="name"] [data-action="skip"]');
  await stage(page, "result");
  assert.ok(await page.isVisible('[data-action="add-name"]'), "Not now leaves the quiet Add your name link");
  await page.click('[data-star-catch="result"] [data-action="board"]');
  await stage(page, "board");
  let rows: Awaited<ReturnType<typeof boardRows>> = [];
  for (const tab of ["All time", "This week"]) {
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForFunction((tab) => document.querySelector("[role=tab][data-state=active]")?.textContent === tab, tab, { timeout: 10_000 });
    rows = await boardRows(page);
    assert.equal(rows.filter((r) => r.you).length, 0, `after Not now the Customer is not on ${tab} (${JSON.stringify(rows)})`);
    assert.equal(await page.$("[data-part=pinned]"), null, `after Not now there is no pinned row of their own under ${tab} either`);
  }
  lap("off the board after Not now");
  const otherCard = toCard(other.page, opts);
  await page.click('[data-star-catch="board"] [data-action="back"]');
  await stage(page, "result");
  await page.click('[data-action="add-name"]');
  await stage(page, "name");
  const inputs = page.locator('[data-star-catch="name"] input');
  await inputs.nth(0).fill(first);
  await inputs.nth(1).fill("quill");
  await page.click('[data-star-catch="name"] button[type=submit]');
  await stage(page, "result");
  await otherCard;
  assert.equal(await page.$('[data-star-catch="result"] [data-action="add-name"]'), null, "once named, the result no longer offers the Add your name link");
  const [own, seen] = await Promise.all([
    page.click('[data-star-catch="result"] [data-action="board"]').then(() => stage(page, "board")).then(() => boardRows(page)),
    boardEverywhere(other.page, opts, true, true),
  ]);
  rows = own;
  const mine = rows.find((r) => r.you);
  assert.ok(mine && mine.name === shown && mine.text.includes("(You)"), `saving puts them on the board as First L. (${JSON.stringify(rows)})`);
  assert.ok(seen.week.includes(shown) && seen.all.includes(shown), `a second, signed-out browser finds "${shown}" on both tabs`);
  lap("named");
  console.log(`ok   nameless Customer: the name step after the round; Not now leaves them off the board; saving puts them on it as "${shown}" (${mine.text})`);

  await me.context.close();
  await other.context.close();
}

runLive([namelessToBoard]).catch((err) => {
  console.error(err);
  process.exit(1);
});
