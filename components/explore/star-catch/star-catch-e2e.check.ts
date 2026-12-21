import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

import type { Browser, BrowserContext, Request } from "playwright";

import { BOARD_VERSIONS } from "@/lib/star-catch/version";

import { letters, newCustomer, signIn, stage } from "../star-catch-board.check";
import { dismissNotice, open, play, result, runLive, startRound, toCard, type Opts } from "../star-catch-round.check";

const DB = process.env.PREVIEW_SUPABASE_URL ?? `http://127.0.0.1:${process.env.PREVIEW_SUPABASE_PORT ?? "54329"}`;

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${DB}/rest/v1/rpc/${fn}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args) });
  assert.ok(res.ok, `the preview database answered ${fn} (${res.status})`);
  return (await res.json()) as T;
}

async function customerId(email: string) {
  const res = await fetch(`${DB}/rest/v1/customers?select=id,email&email=eq.${encodeURIComponent(email)}`);
  const rows = (await res.json()) as { id: string }[];
  assert.equal(rows.length, 1, `the preview database holds one Customer for ${email}`);
  return rows[0]!.id;
}

type Stored = { status: string; score: number | null; taps_sha256: string | null; stats: unknown };
type BoardRow = { rank: number; name: string; score: number; is_viewer: boolean };

async function stored(runId: string, customer: string) {
  const rows = await rpc<(Stored & { elapsed_ms?: number })[]>("star_catch_run", { p_run_id: runId, p_customer_id: customer });
  assert.equal(rows.length, 1, `the preview database holds run ${runId} for this Customer`);
  const run = { ...rows[0]! };
  delete run.elapsed_ms;
  return run;
}

type Best = { customer_id: string; run_id: string; score: number; finished_at: string; name: string };

async function boardRow(customer: string) {
  const rows = await rpc<BoardRow[]>("star_catch_board", { p_customer_id: customer, p_week: true, p_limit: 20, p_sim_versions: BOARD_VERSIONS });
  const mine = rows.filter((r) => r.is_viewer);
  assert.equal(mine.length, 1, `the board has one row for this Customer (${JSON.stringify(rows)})`);
  const bests = await rpc<Best[]>("star_catch_bests", { p_week: true, p_sim_versions: BOARD_VERSIONS });
  const best = bests.filter((b) => b.customer_id === customer);
  assert.equal(best.length, 1, "the week's bests hold one run for this Customer");
  return { rank: mine[0]!.rank, name: mine[0]!.name, score: mine[0]!.score, run: best[0]!.run_id, finishedAt: best[0]!.finished_at };
}
const own = ({ name, score, run, finishedAt }: Awaited<ReturnType<typeof boardRow>>) => ({ name, score, run, finishedAt });

type Captured = { url: string; headers: Record<string, string>; body: string; reply: string };

function captureFinish(context: BrowserContext, runId: () => string | null) {
  const finishes: Captured[] = [];
  const watch = async (req: Request) => {
    const action = req.headers()["next-action"];
    const body = req.postData() ?? "";
    const id = runId();
    if (req.method() !== "POST" || !action || !id || !body.includes(id) || !body.includes('"taps"')) return;
    const res = await req.response();
    const headers = await req.allHeaders();
    for (const h of ["content-length", "cookie", "host", "connection"]) delete headers[h];
    finishes.push({ url: req.url(), headers, body, reply: res ? await res.text() : "" });
  };
  context.on("request", (req) => void watch(req));
  return finishes;
}

export async function e2e(browser: Browser, opts: Opts) {
  const name = `Esme${letters(6)}`;
  const email = await newCustomer(`${name} Kestrel`);
  let runId: string | null = null;
  const { context, page, cdp } = await open(browser, opts, (c) => signIn(c, email));
  const finishes = captureFinish(context, () => runId);
  await dismissNotice(page);
  await toCard(page, opts);
  await startRound(page);
  runId = await page.evaluate(() => (window as unknown as { __starCatch: { round: { runId(): string } } }).__starCatch.round.runId());
  const played = await play(page, cdp, opts);
  const total = await result(page);
  await stage(page, "result");
  const customer = await customerId(email);
  const first = await stored(runId!, customer);
  assert.equal(first.status, "finished", "the run is finished in the preview database");
  assert.equal(total, first.score, `the dialog's total is the score stored for run ${runId} (dialog ${total}, stored ${first.score})`);
  assert.ok(total > 0, `the round scored (${played.catches} catches)`);
  const row = await boardRow(customer);
  assert.equal(row.score, total, `the Customer's board row holds this round's total (${JSON.stringify(row)})`);
  assert.equal(row.name, `${name} K.`, "the board row is under the Customer's name");
  assert.equal(row.run, runId, "the Customer's best this week is this run");

  for (let i = 0; i < 50 && finishes.length === 0; i += 1) await page.waitForTimeout(100);
  assert.equal(finishes.length, 1, `the page sent the finish once (${finishes.length})`);
  const sent = finishes[0]!;
  const parsed = JSON.parse(sent.body) as { runId: string; taps: number[] }[];
  assert.equal(parsed[0]!.runId, runId, "the captured request is this run's finish");
  const accepted = played.taps.filter((t) => t.event !== null).length;
  assert.equal(parsed[0]!.taps.length, accepted * 3, `the captured finish carries every tap the round accepted (${accepted})`);

  const again = await context.request.post(sent.url, { headers: sent.headers, data: sent.body });
  assert.equal(again.status(), 200, "the replayed finish is answered");
  const replyAgain = await again.text();
  assert.equal(replyAgain, sent.reply, "the replayed finish gets the same reply as the first");
  assert.match(replyAgain, /"state":"done"/, "both replies are the finished round");
  assert.match(replyAgain, new RegExp(`"score":${total}\\b`), "both replies carry the stored total");
  const second = await stored(runId!, customer);
  assert.deepEqual(second, first, "after the replay the stored run, its score, digest and stats are unchanged");
  assert.deepEqual(own(await boardRow(customer)), own(row), "after the replay the Customer's board entry (name, score, run and its finished_at) is unchanged");
  console.log(
    `ok   ${opts.label}: signed in as ${name} K., ${played.catches} catches of ${played.aims.length} aimed; dialog ${total} = stored ${first.score}; board row ${row.rank}. ${row.name} ${row.score} (finished ${row.finishedAt}); ` +
      `the captured finish replayed: same reply (${replyAgain.length} bytes), stored score ${second.score}, board entry and finished_at unchanged`,
  );
  await context.close();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runLive([(b) => e2e(b, { width: 1440, height: 900, label: "e2e desktop" })]).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
