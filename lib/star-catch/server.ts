import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminContext } from "@/lib/auth/admin";
import { linkCustomerToAuthUser } from "@/lib/auth/customer-identity";
import { getAuthUser } from "@/lib/auth/user";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { getCurrentCustomerId } from "@/lib/shop/customer-addresses";
import { isFieldId, type FieldId } from "./field";
import type { Result } from "./round";
import { RULES } from "./rules";
import { BOARD_VERSIONS, SIM_VERSION } from "./version";

export const DEADLINE_MS = 128000;
export const TAP_TOLERANCE_MS = 250;
export const BOARD_LIMIT = 20;
export const GUEST_COOKIE = "mp_sc_guest";
export const GUEST_COOKIE_MAX_AGE_S = 30 * 24 * 60 * 60;
export const MAX_TAP_NUMBERS = RULES.maxTaps * 3;

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GUEST_KEY = /^[A-Za-z0-9_-]{43}$/;
const SGT_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Db = Pick<SupabaseClient, "rpc">;

export function newGuestKey(): string {
  return randomBytes(32).toString("base64url");
}

export function isGuestKey(value: unknown): value is string {
  return typeof value === "string" && GUEST_KEY.test(value);
}

export function guestKeyHash(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function isRunId(value: unknown): value is string {
  return typeof value === "string" && RUN_ID.test(value);
}

export function parseTaps(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length > MAX_TAP_NUMBERS || value.length % 3 !== 0) return null;
  const out: number[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const n: unknown = value[i];
    if (typeof n !== "number" || !Number.isSafeInteger(n)) return null;
    out.push(n === 0 ? 0 : n);
  }
  return out;
}

export function tapsDigest(taps: readonly number[]): string {
  return createHash("sha256").update(`[${taps.join(",")}]`).digest("hex");
}

export function weekResetsAt(now: number): string {
  const local = new Date(now + SGT_MS);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  const monday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - sinceMonday * DAY_MS;
  return new Date(monday + 7 * DAY_MS - SGT_MS).toISOString();
}

export interface Owner {
  customerId: string | null;
  guestHash: string | null;
}

export async function resolveOwner(opts: { lang: unknown; cookieKey: unknown; link: boolean }): Promise<Owner> {
  const guestHash = isGuestKey(opts.cookieKey) ? guestKeyHash(opts.cookieKey) : null;
  const user = await getAuthUser();
  if (!user || (await getAdminContext())) return { customerId: null, guestHash };
  const locale = typeof opts.lang === "string" && isSupportedLocale(opts.lang) ? opts.lang : DEFAULT_LOCALE;
  const current = await getCurrentCustomerId();
  if (current) return { customerId: current, guestHash: null };
  if (!opts.link) return { customerId: null, guestHash };
  return { customerId: (await linkCustomerToAuthUser(user, { locale })).id, guestHash: null };
}

export async function isStaffUser(): Promise<boolean> {
  return Boolean(await getAdminContext());
}

async function call<T>(db: Db, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

async function first<T>(db: Db, fn: string, args: Record<string, unknown>): Promise<T | null> {
  const rows = await call<T[] | null>(db, fn, args);
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function asResult(stats: unknown): Result {
  if (!stats || typeof stats !== "object" || typeof (stats as Result).score !== "number") {
    throw new Error("a stored round has no result");
  }
  return stats as Result;
}

export type StartReason = "started" | "off" | "busy";

export async function startRun(
  db: Db,
  owner: Owner,
  field: FieldId,
): Promise<{ reason: StartReason; runId: string | null; seed: number | null }> {
  const row = await first<{ run_id: string | null; seed: number | string | null; reason: string }>(db, "star_catch_start", {
    p_customer_id: owner.customerId,
    p_guest_key_hash: owner.customerId ? null : owner.guestHash,
    p_field: field,
    p_sim_version: SIM_VERSION,
    p_deadline_ms: DEADLINE_MS,
  });
  if (!row || (row.reason !== "started" && row.reason !== "off" && row.reason !== "busy")) {
    throw new Error("star_catch_start gave no answer");
  }
  if (row.reason !== "started") return { reason: row.reason, runId: null, seed: null };
  const seed = num(row.seed);
  if (!isRunId(row.run_id) || seed === null || !Number.isSafeInteger(seed) || seed < 0 || seed > 4294967295) {
    throw new Error("star_catch_start gave a malformed round");
  }
  return { reason: "started", runId: row.run_id, seed };
}

export interface StoredRun {
  status: "open" | "finished";
  simVersion: number;
  field: FieldId;
  seed: number;
  elapsedMs: number;
  expired: boolean;
  tapsSha256: string | null;
  result: Result | null;
}

export async function readRun(db: Db, runId: string, owner: Owner): Promise<StoredRun | null> {
  const row = await first<{
    status: string;
    sim_version: number;
    field: string;
    seed: number | string;
    elapsed_ms: number | string;
    expired: boolean;
    taps_sha256: string | null;
    stats: unknown;
  }>(db, "star_catch_run", { p_run_id: runId, p_customer_id: owner.customerId, p_guest_key_hash: owner.guestHash });
  if (!row) return null;
  const seed = Number(row.seed);
  if ((row.status !== "open" && row.status !== "finished") || !isFieldId(row.field) || !Number.isSafeInteger(seed)) {
    throw new Error("star_catch_run gave a malformed round");
  }
  return {
    status: row.status,
    simVersion: Number(row.sim_version),
    field: row.field,
    seed,
    elapsedMs: Number(row.elapsed_ms),
    expired: row.expired === true,
    tapsSha256: row.taps_sha256,
    result: row.status === "finished" ? asResult(row.stats) : null,
  };
}

export type FinishReason = "finished" | "replayed" | "gone" | "expired" | "early";

export async function finishRun(
  db: Db,
  runId: string,
  owner: Owner,
  taps: readonly number[],
  result: Result,
  flags: number,
): Promise<{ reason: FinishReason; result: Result | null }> {
  const row = await first<{ reason: string; stats: unknown }>(db, "star_catch_finish", {
    p_run_id: runId,
    p_customer_id: owner.customerId,
    p_guest_key_hash: owner.guestHash,
    p_taps: taps,
    p_tolerance_ms: TAP_TOLERANCE_MS,
    p_score: result.score,
    p_stats: result,
    p_flags: flags,
  });
  const reason = row?.reason;
  if (reason === "finished" || reason === "replayed") return { reason, result: asResult(row?.stats) };
  if (reason === "gone" || reason === "expired" || reason === "early") return { reason, result: null };
  throw new Error("star_catch_finish gave no answer");
}

export async function claimRuns(db: Db, customerId: string, guestHash: string): Promise<{ moved: number; bestRunId: string | null }> {
  const row = await first<{ moved: number; best_run_id: string | null }>(db, "star_catch_claim", {
    p_customer_id: customerId,
    p_guest_key_hash: guestHash,
  });
  return { moved: Number(row?.moved ?? 0), bestRunId: row?.best_run_id ?? null };
}

export interface Standing {
  result: Result;
  bestBefore: number | null;
  shownAs: string | null;
  onBoard: boolean;
  weekRank: number | null;
  weekBest: number | null;
  above: { name: string; score: number } | null;
  wouldWeek: number;
  wouldAll: number;
}

export async function readStanding(db: Db, runId: string, owner: Owner): Promise<Standing | null> {
  const row = await first<{
    stats: unknown;
    best_before: number | null;
    shown_as: string | null;
    on_board: boolean | null;
    week_rank: number | string | null;
    week_best: number | null;
    above_name: string | null;
    above_score: number | null;
    would_week: number | string;
    would_all: number | string;
  }>(db, "star_catch_standing", {
    p_run_id: runId,
    p_customer_id: owner.customerId,
    p_guest_key_hash: owner.guestHash,
    p_sim_versions: BOARD_VERSIONS,
  });
  if (!row) return null;
  return {
    result: asResult(row.stats),
    bestBefore: num(row.best_before),
    shownAs: row.shown_as ?? null,
    onBoard: row.on_board === true,
    weekRank: num(row.week_rank),
    weekBest: num(row.week_best),
    above: row.above_name !== null && row.above_name !== undefined ? { name: row.above_name, score: Number(row.above_score) } : null,
    wouldWeek: Number(row.would_week),
    wouldAll: Number(row.would_all),
  };
}

export async function readViewer(db: Db, owner: Owner): Promise<{ best: number | null; shownAs: string | null }> {
  const row = await first<{ best: number | null; shown_as: string | null }>(db, "star_catch_viewer", {
    p_customer_id: owner.customerId,
    p_guest_key_hash: owner.guestHash,
    p_sim_versions: BOARD_VERSIONS,
  });
  return { best: num(row?.best), shownAs: row?.shown_as ?? null };
}

export interface BoardRow {
  rank: number;
  name: string;
  score: number;
  you: boolean;
}

export async function readBoard(db: Db, customerId: string | null, week: boolean): Promise<{ rows: BoardRow[]; players: number }> {
  const rows = await call<{ rank: number | string; name: string; score: number; is_viewer: boolean; players: number | string }[] | null>(
    db,
    "star_catch_board",
    { p_customer_id: customerId, p_week: week, p_limit: BOARD_LIMIT, p_sim_versions: BOARD_VERSIONS },
  );
  const list = Array.isArray(rows) ? rows : [];
  return {
    rows: list.map((r) => ({ rank: Number(r.rank), name: String(r.name), score: Number(r.score), you: r.is_viewer === true })),
    players: list.length > 0 ? Number(list[0].players) : 0,
  };
}

export async function readPlace(db: Db, score: number, week: boolean): Promise<number> {
  return Number(await call<number | string>(db, "star_catch_place", { p_score: score, p_week: week, p_sim_versions: BOARD_VERSIONS }));
}
