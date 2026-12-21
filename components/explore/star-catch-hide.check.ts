import assert from "node:assert/strict";

import type { Browser, Page } from "playwright";

import { boardEverywhere, boardFromCard, boardRows, signIn } from "./star-catch-board.check";
import { dismissNotice, open, runLive, type Opts } from "./star-catch-round.check";

const EMAIL = "sc-47th@preview.local";
const NAME = "Priya N.";

const link = (page: Page) => page.textContent('[data-action="hide"]');

async function hideThenShow(browser: Browser) {
  const opts: Opts = { width: 1440, height: 900, label: "hide" };
  const [me, other] = await Promise.all([open(browser, opts, (c) => signIn(c, EMAIL)), open(browser, { ...opts, label: "other" })]);
  await dismissNotice(me.page);
  await dismissNotice(other.page);
  let rows = await boardFromCard(me.page, opts);
  if ((await link(me.page)) === "Show me on the leaderboard") {
    await me.page.click('[data-action="hide"]');
    await me.page.waitForSelector("[data-you]", { timeout: 20_000 });
    rows = await boardRows(me.page);
  }
  const mine = rows.find((r) => r.you);
  assert.ok(mine && mine.name === NAME && mine.text.includes("(You)"), `${NAME} starts on the board, marked (You) (${JSON.stringify(rows)})`);
  let seen = await boardEverywhere(other.page, opts, false, true);
  assert.ok(seen.week.includes(NAME) && seen.all.includes(NAME), `a signed-out browser sees ${NAME} on both tabs before the hide`);

  await me.page.click('[data-action="hide"]');
  await me.page.waitForSelector("[data-part=hidden]", { timeout: 20_000 });
  assert.equal(await me.page.textContent("[data-part=hidden]"), "You are hidden from the leaderboard.");
  assert.equal(await link(me.page), "Show me on the leaderboard");
  rows = await boardRows(me.page);
  assert.equal(rows.some((r) => r.you || r.name === NAME), false, "hidden: the row is gone from her own board");
  seen = await boardEverywhere(other.page, opts, false, true);
  assert.equal(seen.week.includes(NAME), false, `hidden: a second, signed-out browser does not see ${NAME} anywhere on This week (${seen.week})`);
  assert.equal(seen.all.includes(NAME), false, `hidden: a second, signed-out browser does not see ${NAME} anywhere on All time (${seen.all})`);

  await me.page.click('[data-action="hide"]');
  await me.page.waitForSelector("[data-you]", { timeout: 20_000 });
  assert.equal(await link(me.page), "Hide me from the leaderboard");
  seen = await boardEverywhere(other.page, opts, false, true);
  assert.ok(seen.week.includes(NAME) && seen.all.includes(NAME) && !seen.week.includes("(You)"), `shown again: the signed-out browser sees ${NAME} on both tabs, not as (You)`);
  console.log(`ok   hide: ${NAME} leaves the board for herself and, on both tabs, for a second, signed-out browser ("You are hidden from the leaderboard."); show: the row returns for both`);
  await me.context.close();
  await other.context.close();
}

runLive([hideThenShow]).catch((err) => {
  console.error(err);
  process.exit(1);
});
