import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminContext } from "@/lib/auth/admin";
import { linkCustomerToAuthUser } from "@/lib/auth/customer-identity";
import { loadPartnerRow } from "@/lib/auth/partner";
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

export interface Caller extends Owner {
  signedIn: boolean;
  notCustomer: boolean;
}

export async function isNotCustomer(): Promise<boolean> {
  if (await getAdminContext()) return true;
  const user = await getAuthUser();
  if (!user) return false;
  return (await loadPartnerRow(user))?.application_status === "approved";
}

export async function ownCustomerId(): Promise<string | null> {
  return (await getAuthUser()) ? await getCurrentCustomerId() : null;
}

export async function resolveOwner(opts: { lang: unknown; cookieKey: unknown; link: boolean }): Promise<Caller> {
  const guestHash = isGuestKey(opts.cookieKey) ? guestKeyHash(opts.cookieKey) : null;
  const user = await getAuthUser();
  if (!user) return { customerId: null, guestHash, signedIn: false, notCustomer: false };
  if (await isNotCustomer()) return { customerId: null, guestHash, signedIn: true, notCustomer: true };
  const locale = typeof opts.lang === "string" && isSupportedLocale(opts.lang) ? opts.lang : DEFAULT_LOCALE;
  const current = await getCurrentCustomerId();
  if (current) return { customerId: current, guestHash: null, signedIn: true, notCustomer: false };
  if (!opts.link) return { customerId: null, guestHash, signedIn: true, notCustomer: false };
  return { customerId: (await linkCustomerToAuthUser(user, { locale })).id, guestHash: null, signedIn: true, notCustomer: false };
}

export const NAME_MAX = 30;
export const MAX_NONSPACING_MARKS_IN_A_ROW = 3;
export const MAX_MARKS_IN_A_ROW = 6;
export const FALLBACK_NAME = "Star catcher";

const IS_LETTER = /^\p{L}$/u;
const IS_IGNORABLE = /^\p{DI}$/u;
const IS_NONSPACING = /^\p{Mn}$/u;
const IS_SPACING = /^\p{Mc}$/u;
const IS_SPACE = /^\s$/u;
const PUNCTUATION = new Set(["-", "'", "\u2019"]);
const JOINERS = new Set(["\u200C", "\u200D"]);

type Kind = "letter" | "mark" | "joiner" | "space" | "punct";

function scanName(value: string): { kept: string; dropped: boolean } {
  const out: { ch: string; kind: Kind }[] = [];
  let dropped = false;
  let nonspacing = 0;
  let marks = 0;
  const drop = () => {
    dropped = true;
  };
  for (const ch of value) {
    const last = out.at(-1)?.kind;
    if (JOINERS.has(ch)) {
      if (last === "letter" || last === "mark") out.push({ ch, kind: "joiner" });
      else drop();
    } else if (IS_IGNORABLE.test(ch)) {
      drop();
    } else if (IS_LETTER.test(ch)) {
      out.push({ ch, kind: "letter" });
      nonspacing = 0;
      marks = 0;
    } else if (IS_NONSPACING.test(ch) || IS_SPACING.test(ch)) {
      const nonspacingMark = IS_NONSPACING.test(ch);
      const fits = marks < MAX_MARKS_IN_A_ROW && (!nonspacingMark || nonspacing < MAX_NONSPACING_MARKS_IN_A_ROW);
      if ((last === "letter" || last === "mark") && fits) {
        out.push({ ch, kind: "mark" });
        marks += 1;
        nonspacing = nonspacingMark ? nonspacing + 1 : 0;
      } else drop();
    } else if (IS_SPACE.test(ch)) {
      if (ch !== " ") drop();
      if (out.length > 0 && last !== "space") out.push({ ch: " ", kind: "space" });
      nonspacing = 0;
      marks = 0;
    } else if (PUNCTUATION.has(ch)) {
      out.push({ ch, kind: "punct" });
      nonspacing = 0;
      marks = 0;
    } else drop();
  }
  while (out.at(-1)?.kind === "space") out.pop();
  return { kept: out.map((c) => c.ch).join(""), dropped };
}

function hasLetter(value: string): boolean {
  for (const ch of value) if (IS_LETTER.test(ch) && !IS_IGNORABLE.test(ch)) return true;
  return false;
}

function cleanTyped(value: string): string | null {
  for (const ch of value) if (IS_IGNORABLE.test(ch) && !JOINERS.has(ch)) return null;
  const collapsed = value.replace(/\s+/gu, " ").trim();
  const { kept, dropped } = scanName(collapsed);
  return dropped || kept !== collapsed ? null : kept;
}

function nameOk(value: string | null, required: boolean): value is string {
  if (value === null) return false;
  const length = [...value].length;
  if (length === 0) return !required;
  return length <= NAME_MAX && hasLetter(value);
}

export function parseName(first: unknown, last: unknown): { first: string; last: string } | null {
  if (typeof first !== "string" || (last !== undefined && last !== null && typeof last !== "string")) return null;
  const f = cleanTyped(first);
  const l = cleanTyped(typeof last === "string" ? last : "");
  return nameOk(f, true) && nameOk(l, false) ? { first: f, last: l } : null;
}

export function publicName(name: string): string {
  const parts = /^([\s\S]+) ([\s\S])\.$/u.exec(name);
  const first = scanName(parts ? parts[1] : name).kept;
  const initial = parts && IS_LETTER.test(parts[2]) && !IS_IGNORABLE.test(parts[2]) ? parts[2] : null;
  const shown = hasLetter(first) ? first : FALLBACK_NAME;
  return initial ? `${shown} ${initial}.` : shown;
}

const shownName = (name: string | null | undefined): string | null => (name === null || name === undefined ? null : publicName(name));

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
    shownAs: shownName(row.shown_as),
    onBoard: row.on_board === true,
    weekRank: num(row.week_rank),
    weekBest: num(row.week_best),
    above: row.above_name !== null && row.above_name !== undefined ? { name: publicName(row.above_name), score: Number(row.above_score) } : null,
    wouldWeek: Number(row.would_week),
    wouldAll: Number(row.would_all),
  };
}

export async function readViewer(db: Db, owner: Owner): Promise<{ best: number | null; shownAs: string | null; hidden: boolean }> {
  const row = await first<{ best: number | null; shown_as: string | null; hidden: boolean | null }>(db, "star_catch_viewer", {
    p_customer_id: owner.customerId,
    p_guest_key_hash: owner.guestHash,
    p_sim_versions: BOARD_VERSIONS,
  });
  return { best: num(row?.best), shownAs: shownName(row?.shown_as), hidden: row?.hidden === true };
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
    rows: list.map((r) => ({ rank: Number(r.rank), name: publicName(String(r.name)), score: Number(r.score), you: r.is_viewer === true })),
    players: list.length > 0 ? Number(list[0].players) : 0,
  };
}

export async function readPlace(db: Db, score: number, week: boolean): Promise<number> {
  return Number(await call<number | string>(db, "star_catch_place", { p_score: score, p_week: week, p_sim_versions: BOARD_VERSIONS }));
}

export async function setName(db: Db, customerId: string, name: { first: string; last: string }): Promise<string | null> {
  const shown = await call<string | null>(db, "star_catch_set_name", { p_customer_id: customerId, p_first: name.first, p_last: name.last });
  return typeof shown === "string" && shown !== "" ? publicName(shown) : null;
}

export async function setHidden(db: Db, customerId: string, hidden: boolean): Promise<boolean> {
  const now = await call<boolean | null>(db, "star_catch_set_hidden", { p_customer_id: customerId, p_hidden: hidden });
  if (typeof now !== "boolean") throw new Error("star_catch_set_hidden gave no answer");
  return now;
}

export function weekOf(rows: readonly BoardRow[]): { rank: number; best: number; above: { name: string; score: number } | null } | null {
  const mine = rows.find((r) => r.you);
  if (!mine) return null;
  const above = rows.find((r) => r.rank === mine.rank - 1);
  return { rank: mine.rank, best: mine.score, above: above ? { name: above.name, score: above.score } : null };
}
