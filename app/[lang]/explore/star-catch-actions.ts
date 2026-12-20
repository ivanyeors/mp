"use server";

import { cookies, headers } from "next/headers";
import { getAuthUser } from "@/lib/auth/user";
import { ipFromHeaders, rateLimitExceeded } from "@/lib/rate-limit";
import { isFieldId, type FieldId } from "@/lib/star-catch/field";
import { plausibilityFlags } from "@/lib/star-catch/plausible";
import { replay, type Result } from "@/lib/star-catch/round";
import { RULES } from "@/lib/star-catch/rules";
import {
  claimRuns,
  finishRun,
  GUEST_COOKIE,
  GUEST_COOKIE_MAX_AGE_S,
  guestKeyHash,
  isGuestKey,
  isRunId,
  newGuestKey,
  ownCustomerId,
  parseName,
  parseTaps,
  readBoard,
  readPlace,
  readRun,
  readStanding,
  readViewer,
  resolveOwner,
  setHidden,
  setName,
  startRun,
  TAP_TOLERANCE_MS,
  tapsDigest,
  weekOf,
  weekResetsAt,
  type Caller,
  type Owner,
  type Standing,
} from "@/lib/star-catch/server";
import { SIM_VERSION } from "@/lib/star-catch/version";
import { supabaseAdmin } from "@/lib/supabase/server";

export type StarCatchWeek = { rank: number; best: number; above: { name: string; score: number } | null };

export type StarCatchPlaced = {
  result: Result;
  guest: boolean;
  notCustomer: boolean;
  best: { before: number | null; isNew: boolean };
  week: StarCatchWeek | null;
  wouldRank: { week: number; all: number } | null;
  shownAs: string | null;
  needsName: boolean;
  onBoard: boolean;
};

export type StarCatchStartReply =
  | { state: "started"; runId: string; seed: number; field: FieldId; durationMs: number; guest: boolean; best: number | null }
  | { state: "stale" }
  | { state: "busy" }
  | { state: "off" }
  | { state: "rejected" }
  | { state: "unavailable" };

export type StarCatchFinishReply =
  | ({ state: "done" } & StarCatchPlaced)
  | { state: "rejected" }
  | { state: "expired" }
  | { state: "stale" }
  | { state: "unavailable" };

export type StarCatchClaimReply =
  | ({ state: "claimed"; moved: number } & StarCatchPlaced)
  | { state: "nothing" }
  | { state: "signed_out" }
  | { state: "unavailable" };

export type StarCatchViewer =
  | { kind: "guest" }
  | { kind: "customer"; shownAs: string | null; hidden: boolean }
  | { kind: "not_customer" };

export type StarCatchBoardReply =
  | {
      state: "ok";
      range: "week" | "all";
      rows: { rank: number; name: string; score: number; you: boolean }[];
      players: number;
      best: number | null;
      wouldRank: number | null;
      resetsAt: string;
      viewer: StarCatchViewer;
    }
  | { state: "rejected" }
  | { state: "unavailable" };

export type StarCatchNameReply =
  | { state: "saved"; shownAs: string; week: StarCatchWeek | null; onBoard: boolean }
  | { state: "invalid" }
  | { state: "signed_out" }
  | { state: "not_customer" }
  | { state: "unavailable" };

export type StarCatchHideReply =
  | { state: "saved"; hidden: boolean }
  | { state: "rejected" }
  | { state: "signed_out" }
  | { state: "not_customer" }
  | { state: "unavailable" };

const TEN_MINUTES = 10 * 60 * 1000;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

function fieldsOf(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

function failed(action: string, e: unknown): { state: "unavailable" } {
  console.error(`[star-catch] ${action} failed:`, e instanceof Error ? e.message : String(e));
  return { state: "unavailable" };
}

async function callerIp(): Promise<string> {
  return ipFromHeaders(await headers());
}

async function limited(limits: { bucket: string; key: string; windowMs: number; max: number }[]): Promise<boolean> {
  return (await Promise.all(limits.map((l) => rateLimitExceeded(l)))).some(Boolean);
}

function viewerOf(owner: Caller, viewer: { shownAs: string | null; hidden: boolean }): StarCatchViewer {
  if (owner.notCustomer) return { kind: "not_customer" };
  if (owner.customerId === null) return { kind: "guest" };
  return { kind: "customer", shownAs: viewer.shownAs, hidden: viewer.hidden };
}

function placed(result: Result, guest: boolean, s: Standing | null, notCustomer = false): StarCatchPlaced {
  const before = s?.bestBefore ?? null;
  const onBoard = !guest && s?.onBoard === true;
  const shownAs = guest ? null : (s?.shownAs ?? null);
  return {
    result,
    guest,
    notCustomer,
    best: { before, isNew: s !== null && (before === null ? result.score > 0 : result.score > before) },
    week: onBoard && s?.weekRank != null && s.weekBest != null ? { rank: s.weekRank, best: s.weekBest, above: s.above } : null,
    wouldRank: guest && !notCustomer && s ? { week: s.wouldWeek, all: s.wouldAll } : null,
    shownAs,
    needsName: !guest && s !== null && shownAs === null,
    onBoard,
  };
}

async function standingWithRetries(runId: string, owner: Owner): Promise<Standing | null> {
  let last: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await readStanding(supabaseAdmin(), runId, owner);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

async function standingOrNull(runId: string, owner: Owner): Promise<Standing | null> {
  try {
    return await readStanding(supabaseAdmin(), runId, owner);
  } catch (e) {
    console.error("[star-catch] standing read failed:", e instanceof Error ? e.message : String(e));
    return null;
  }
}

export async function startStarCatch(input: { field: FieldId; sim: number; lang: string }): Promise<StarCatchStartReply> {
  try {
    const { field, sim, lang } = fieldsOf(input);
    if (!isFieldId(field) || typeof sim !== "number" || !Number.isInteger(sim)) return { state: "rejected" };
    if (sim !== SIM_VERSION) return { state: "stale" };

    const ip = await callerIp();
    if (await limited([{ bucket: "star-catch-start-ip", key: ip, windowMs: TEN_MINUTES, max: 40 }])) return { state: "busy" };

    const jar = await cookies();
    const owner = await resolveOwner({ lang, cookieKey: jar.get(GUEST_COOKIE)?.value, link: true });
    const known = owner.customerId ?? (owner.guestHash ? `g:${owner.guestHash}` : null);
    const held = known
      ? await limited([
          { bucket: "star-catch-start-owner", key: known, windowMs: TEN_MINUTES, max: 12 },
          { bucket: "star-catch-start-owner-day", key: known, windowMs: DAY, max: 200 },
        ])
      : await limited([{ bucket: "star-catch-start-new-ip", key: ip, windowMs: TEN_MINUTES, max: 10 }]);
    if (held) return { state: "busy" };
    const newKey = known ? null : newGuestKey();
    const runOwner: Owner = { customerId: owner.customerId, guestHash: newKey ? guestKeyHash(newKey) : owner.guestHash };

    const db = supabaseAdmin();
    const run = await startRun(db, runOwner, field);
    if (run.reason !== "started" || run.runId === null || run.seed === null) return { state: run.reason === "off" ? "off" : "busy" };

    if (newKey) {
      jar.set(GUEST_COOKIE, newKey, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: GUEST_COOKIE_MAX_AGE_S,
      });
    }
    const best = await readViewer(db, runOwner).then(
      (v) => v.best,
      () => null,
    );
    return {
      state: "started",
      runId: run.runId,
      seed: run.seed,
      field,
      durationMs: RULES.durationMs,
      guest: runOwner.customerId === null,
      best,
    };
  } catch (e) {
    return failed("start", e);
  }
}

export async function finishStarCatch(input: { runId: string; taps: number[] }): Promise<StarCatchFinishReply> {
  try {
    const { runId, taps: rawTaps } = fieldsOf(input);
    const taps = parseTaps(rawTaps);
    if (!isRunId(runId) || taps === null) return { state: "rejected" };

    if (await limited([{ bucket: "star-catch-finish-ip", key: await callerIp(), windowMs: TEN_MINUTES, max: 80 }])) {
      return { state: "unavailable" };
    }

    const jar = await cookies();
    const owner = await resolveOwner({ lang: null, cookieKey: jar.get(GUEST_COOKIE)?.value, link: true });
    if (!owner.customerId && !owner.guestHash) return { state: "rejected" };
    const guest = owner.customerId === null;

    const db = supabaseAdmin();
    const row = await readRun(db, runId, owner);
    if (!row) return { state: "rejected" };

    if (row.status === "finished") {
      if (row.tapsSha256 !== tapsDigest(taps) || !row.result) return { state: "rejected" };
      return { state: "done", ...placed(row.result, guest, await standingOrNull(runId, owner), owner.notCustomer) };
    }
    if (row.simVersion !== SIM_VERSION) return { state: "stale" };
    if (row.expired) return { state: "expired" };
    if (taps.length > 0 && taps[taps.length - 3] > row.elapsedMs + TAP_TOLERANCE_MS) return { state: "rejected" };

    const played = replay(RULES, row.seed, row.field, taps);
    if (!played) return { state: "rejected" };
    const flags = plausibilityFlags(played.round, taps);

    const finished = await finishRun(db, runId, owner, taps, played.result, flags);
    if (finished.reason === "expired") return { state: "expired" };
    if (finished.reason !== "finished" && finished.reason !== "replayed") return { state: "rejected" };
    const result = finished.result ?? played.result;
    return { state: "done", ...placed(result, guest, await standingOrNull(runId, owner), owner.notCustomer) };
  } catch (e) {
    return failed("finish", e);
  }
}

export async function claimStarCatchRuns(input: { lang: string }): Promise<StarCatchClaimReply> {
  try {
    const { lang } = fieldsOf(input);
    if (await limited([{ bucket: "star-catch-read-ip", key: await callerIp(), windowMs: MINUTE, max: 30 }])) {
      return { state: "unavailable" };
    }
    if (!(await getAuthUser())) return { state: "signed_out" };
    const jar = await cookies();
    const key = jar.get(GUEST_COOKIE)?.value;
    if (!isGuestKey(key)) return { state: "nothing" };

    const owner = await resolveOwner({ lang, cookieKey: key, link: true });
    if (owner.notCustomer || !owner.customerId) return { state: "nothing" };
    const db = supabaseAdmin();
    const claim = await claimRuns(db, owner.customerId, guestKeyHash(key));
    if (claim.moved === 0 || !claim.bestRunId) {
      jar.delete(GUEST_COOKIE);
      return { state: "nothing" };
    }
    const standing = await standingWithRetries(claim.bestRunId, owner);
    if (!standing) throw new Error("a claimed round has no standing");
    jar.delete(GUEST_COOKIE);
    return { state: "claimed", moved: claim.moved, ...placed(standing.result, false, standing) };
  } catch (e) {
    return failed("claim", e);
  }
}

export async function readStarCatchBoard(input: { range: "week" | "all" }): Promise<StarCatchBoardReply> {
  try {
    const { range } = fieldsOf(input);
    if (range !== "week" && range !== "all") return { state: "rejected" };
    if (await limited([{ bucket: "star-catch-read-ip", key: await callerIp(), windowMs: MINUTE, max: 30 }])) {
      return { state: "unavailable" };
    }
    const jar = await cookies();
    const owner = await resolveOwner({ lang: null, cookieKey: jar.get(GUEST_COOKIE)?.value, link: false });
    const db = supabaseAdmin();
    const week = range === "week";
    const [board, viewer] = await Promise.all([readBoard(db, owner.customerId, week), readViewer(db, owner)]);
    const wouldRank =
      owner.customerId === null && !owner.notCustomer && viewer.best !== null ? await readPlace(db, viewer.best, week) : null;
    return {
      state: "ok",
      range,
      rows: board.rows,
      players: board.players,
      best: viewer.best,
      wouldRank,
      resetsAt: weekResetsAt(Date.now()),
      viewer: viewerOf(owner, viewer),
    };
  } catch (e) {
    return failed("board", e);
  }
}

async function customerCaller(
  keepOwnRow: boolean,
): Promise<{ state: "signed_out" | "not_customer" } | { state: "ok"; customerId: string }> {
  const own = keepOwnRow ? await ownCustomerId() : null;
  if (own) return { state: "ok", customerId: own };
  const owner = await resolveOwner({ lang: null, cookieKey: null, link: true });
  if (owner.notCustomer) return { state: "not_customer" };
  if (!owner.signedIn || !owner.customerId) return { state: "signed_out" };
  return { state: "ok", customerId: owner.customerId };
}

export async function saveStarCatchName(input: { first: string; last: string }): Promise<StarCatchNameReply> {
  try {
    const { first, last } = fieldsOf(input);
    if (await limited([{ bucket: "star-catch-name-ip", key: await callerIp(), windowMs: TEN_MINUTES, max: 30 }])) {
      return { state: "unavailable" };
    }
    const caller = await customerCaller(false);
    if (caller.state !== "ok") return { state: caller.state };
    const { customerId } = caller;
    if (await limited([{ bucket: "star-catch-name", key: customerId, windowMs: TEN_MINUTES, max: 5 }])) {
      return { state: "unavailable" };
    }
    const name = parseName(first, last);
    if (!name) return { state: "invalid" };

    const db = supabaseAdmin();
    const shownAs = await setName(db, customerId, name);
    if (shownAs === null) return { state: "unavailable" };
    const [week, all] = await Promise.all([readBoard(db, customerId, true), readBoard(db, customerId, false)]);
    return { state: "saved", shownAs, week: weekOf(week.rows), onBoard: all.rows.some((r) => r.you) };
  } catch (e) {
    return failed("name", e);
  }
}

export async function setStarCatchHidden(input: { hidden: boolean }): Promise<StarCatchHideReply> {
  try {
    const { hidden } = fieldsOf(input);
    if (typeof hidden !== "boolean") return { state: "rejected" };
    if (await limited([{ bucket: "star-catch-hide-ip", key: await callerIp(), windowMs: TEN_MINUTES, max: 30 }])) {
      return { state: "unavailable" };
    }
    const caller = await customerCaller(true);
    if (caller.state !== "ok") return { state: caller.state };
    const { customerId } = caller;
    if (await limited([{ bucket: "star-catch-hide", key: customerId, windowMs: TEN_MINUTES, max: 20 }])) {
      return { state: "unavailable" };
    }
    return { state: "saved", hidden: await setHidden(supabaseAdmin(), customerId, hidden) };
  } catch (e) {
    return failed("hide", e);
  }
}
