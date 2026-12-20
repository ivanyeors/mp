import assert from "node:assert/strict";

import type { Browser, Page } from "playwright";

import { boardFromCard, boardRows, closeDialog, signIn } from "./star-catch-board.check";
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
  rows = await boardFromCard(other.page, opts);
  assert.ok(rows.some((r) => r.name === NAME), `a signed-out browser sees ${NAME} before the hide`);
  await closeDialog(other.page);

  await me.page.click('[data-action="hide"]');
  await me.page.waitForSelector("[data-part=hidden]", { timeout: 20_000 });
  assert.equal(await me.page.textContent("[data-part=hidden]"), "You are hidden from the leaderboard.");
  assert.equal(await link(me.page), "Show me on the leaderboard");
  rows = await boardRows(me.page);
  assert.equal(rows.some((r) => r.you || r.name === NAME), false, "hidden: the row is gone from her own board");
  rows = await boardFromCard(other.page, opts);
  assert.equal(rows.some((r) => r.name === NAME), false, `hidden: a second, signed-out browser does not see ${NAME} (${rows.map((r) => r.name).join(", ")})`);
  await closeDialog(other.page);

  await me.page.click('[data-action="hide"]');
  await me.page.waitForSelector("[data-you]", { timeout: 20_000 });
  assert.equal(await link(me.page), "Hide me from the leaderboard");
  rows = await boardFromCard(other.page, opts);
  assert.ok(rows.some((r) => r.name === NAME && !r.you), `shown again: the signed-out browser sees ${NAME} (${rows.map((r) => r.name).join(", ")})`);
  console.log(`ok   hide: ${NAME} leaves the board for herself and for a second, signed-out browser ("You are hidden from the leaderboard."); show: the row returns for both`);
  await me.context.close();
  await other.context.close();
}

runLive([hideThenShow]).catch((err) => {
  console.error(err);
  process.exit(1);
});
