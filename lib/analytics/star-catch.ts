import type { SupabaseClient } from "@supabase/supabase-js";
import { publicName, weekResetsAt } from "@/lib/star-catch/server";
import { BOARD_VERSIONS } from "@/lib/star-catch/version";
import {
  RUNS_CAP,
  RUNS_PAGE,
  STAFF_BOARD_LIMIT,
  type KeptOff,
  type PlayCounts,
  type StaffBoard,
  type StaffBoardRow,
  type StarCatchFigures,
} from "./star-catch-shape";

export * from "./star-catch-shape";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MISSING = new Set(["PGRST202", "PGRST205", "42883", "42P01"]);

type Db = Pick<SupabaseClient, "rpc" | "from">;
type DbError = { code?: string; message?: string } | null;

export interface BestRow {
  customer_id: string;
  run_id: string;
  score: number | string;
  finished_at: string;
  name: string;
}

export class StarCatchMissing extends Error {}

function check(what: string, error: DbError): void {
  if (!error) return;
  if (error.code && MISSING.has(error.code)) throw new StarCatchMissing(what);
  throw new Error(`${what}: ${error.message ?? "failed"}`);
}

function instant(at: string): [number, number] {
  const fraction = /\.(\d+)/.exec(at)?.[1] ?? "";
  return [Date.parse(at), Number(fraction.padEnd(6, "0").slice(3, 6))];
}

export function compareBests(a: BestRow, b: BestRow): number {
  const score = Number(b.score) - Number(a.score);
  if (score !== 0) return score;
  const [am, au] = instant(a.finished_at);
  const [bm, bu] = instant(b.finished_at);
  if (am !== bm) return am - bm;
  if (au !== bu) return au - bu;
  return a.run_id < b.run_id ? -1 : a.run_id > b.run_id ? 1 : 0;
}

export function rankBests(rows: readonly BestRow[], withCustomers: boolean, limit = STAFF_BOARD_LIMIT): StaffBoardRow[] {
  return [...rows]
    .sort(compareBests)
    .slice(0, limit)
    .map((r, i) => ({
      rank: i + 1,
      name: publicName(String(r.name)),
      score: Number(r.score),
      finishedAt: r.finished_at,
      customerId: withCustomers ? r.customer_id : null,
    }));
}

export async function readStaffBoard(db: Db, week: boolean, withCustomers: boolean): Promise<StaffBoard> {
  const { data, error, count } = await db
    .rpc("star_catch_bests", { p_week: week, p_sim_versions: BOARD_VERSIONS }, { count: "exact" })
    .order("score", { ascending: false })
    .order("finished_at", { ascending: true })
    .order("run_id", { ascending: true })
    .limit(STAFF_BOARD_LIMIT);
  check("star_catch_bests", error);
  const rows = Array.isArray(data) ? (data as BestRow[]) : [];
  return { rows: rankBests(rows, withCustomers), players: typeof count === "number" ? count : rows.length };
}

export interface RunRow {
  id: string;
  customer_id: string | null;
  guest_key_hash: string | null;
  eligible: boolean;
  sim_version: number;
  finished_at: string;
}

export function weekStartOf(now: number): number {
  return Date.parse(weekResetsAt(now)) - WEEK_MS;
}

export function countPlay(runs: readonly RunRow[], blocked: ReadonlySet<string>, hidden: ReadonlySet<string>): PlayCounts {
  const customers = new Set<string>();
  const guests = new Set<string>();
  const keptOff: KeptOff = { olderRules: 0, blocked: 0, hidden: 0, flagged: 0 };
  for (const r of runs) {
    if (r.customer_id) customers.add(r.customer_id);
    else if (r.guest_key_hash) guests.add(r.guest_key_hash);
    if (!BOARD_VERSIONS.includes(Number(r.sim_version))) keptOff.olderRules += 1;
    else if (r.customer_id && blocked.has(r.customer_id)) keptOff.blocked += 1;
    else if (r.customer_id && hidden.has(r.customer_id)) keptOff.hidden += 1;
    else if (!r.eligible) keptOff.flagged += 1;
  }
  return { rounds: runs.length, customers: customers.size, guests: guests.size, keptOff };
}

const RUN_COLUMNS = "id, customer_id, guest_key_hash, eligible, sim_version, finished_at";

function finishedRuns(db: Db, since: string | null, after: string | null, limit: number) {
  let q = db.from("star_catch_runs").select(RUN_COLUMNS).eq("status", "finished");
  if (since !== null) q = q.gte("finished_at", since);
  if (after !== null) q = q.gt("id", after);
  return q.order("id", { ascending: true }).limit(limit);
}

export async function readFinishedRuns(db: Db, since: string | null): Promise<{ runs: RunRow[]; capped: boolean }> {
  const runs: RunRow[] = [];
  let after: string | null = null;
  while (runs.length < RUNS_CAP) {
    const want = Math.min(RUNS_PAGE, RUNS_CAP - runs.length);
    const { data, error } = await finishedRuns(db, since, after, want);
    check("star_catch_runs", error);
    const page = Array.isArray(data) ? (data as RunRow[]) : [];
    runs.push(...page);
    if (page.length < want) return { runs, capped: false };
    after = page[page.length - 1].id;
  }
  const { data, error } = await finishedRuns(db, since, after, 1);
  check("star_catch_runs", error);
  return { runs, capped: Array.isArray(data) && data.length > 0 };
}

async function readIds(db: Db, table: "star_catch_blocks" | "star_catch_hidden"): Promise<Set<string>> {
  const { data, error } = await db.from(table).select("customer_id");
  check(table, error);
  return new Set((Array.isArray(data) ? (data as { customer_id: string }[]) : []).map((r) => r.customer_id));
}

export async function readStarCatchFigures(db: Db, opts: { withCustomers: boolean; now: number }): Promise<StarCatchFigures> {
  try {
    const weekStart = weekStartOf(opts.now);
    const [week, allTime, thisWeek, finished, blocked, hidden] = await Promise.all([
      readStaffBoard(db, true, opts.withCustomers),
      readStaffBoard(db, false, opts.withCustomers),
      readFinishedRuns(db, new Date(weekStart).toISOString()),
      readFinishedRuns(db, null),
      readIds(db, "star_catch_blocks"),
      readIds(db, "star_catch_hidden"),
    ]);
    return {
      state: "ready",
      week,
      allTime,
      played: { week: countPlay(thisWeek.runs, blocked, hidden), allTime: countPlay(finished.runs, blocked, hidden) },
      weekStartsAt: new Date(weekStart).toISOString(),
      weekResetsAt: weekResetsAt(opts.now),
      capped: { week: thisWeek.capped, allTime: finished.capped },
    };
  } catch (e) {
    if (e instanceof StarCatchMissing) return { state: "missing" };
    throw e;
  }
}
