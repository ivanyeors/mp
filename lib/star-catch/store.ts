import type {
  StarCatchBoardReply,
  StarCatchClaimReply,
  StarCatchFinishReply,
  StarCatchHideReply,
  StarCatchNameReply,
  StarCatchPlaced,
  StarCatchStartReply,
} from "@/app/[lang]/explore/star-catch-actions";
import { FIELDS, type FieldId } from "./field";
import { advance, createRound, end, replay, tap, tapAllowed, touch, type Result, type Round, type SimEvent } from "./round";
import { multiplier, RULES } from "./rules";
import { SIM_VERSION } from "./version";
import { viewToField, type ViewRect } from "./view";

export type BoardRange = "week" | "all";

export type StarCatchBoard = Extract<StarCatchBoardReply, { state: "ok" }>;
export type StarCatchDone = Extract<StarCatchFinishReply, { state: "done" }>;

export interface StarCatchActions {
  start(input: { field: FieldId; sim: number; lang: string }): Promise<StarCatchStartReply>;
  finish(input: { runId: string; taps: number[] }): Promise<StarCatchFinishReply>;
  claim(input: { lang: string }): Promise<StarCatchClaimReply>;
  board(input: { range: BoardRange }): Promise<StarCatchBoardReply>;
  name?: (input: { first: string; last: string }) => Promise<StarCatchNameReply>;
  hide?: (input: { hidden: boolean }) => Promise<StarCatchHideReply>;
}

export interface StarCatchStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StarCatchDeps {
  actions: StarCatchActions;
  lang: string;
  now(): number;
  epoch(): number;
  setTimer(callback: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  storage: StarCatchStorage | null;
  onOnline(callback: () => void): (() => void) | void;
  reload(): void;
}

export type RainbowPip = "pending" | "caught" | "away";

export interface StarCatchHud {
  stardust: number;
  combo: number;
  mult: number;
  step: { done: number; size: number } | null;
  rushUntil: number;
  secondsLeft: number;
  rainbows: RainbowPip[];
  best: number | null;
  bestPassed: boolean;
  leaveArmed: boolean;
}

export type StarCatchError = "start" | "rest" | "off" | "stale" | "save" | "save-gone" | "refused" | "claim";

export type StarCatchSnapshot =
  | { phase: "hidden" }
  | { phase: "invited"; best: number | null }
  | { phase: "howto"; best: number | null }
  | { phase: "starting"; field: FieldId; step: "request" }
  | { phase: "starting"; field: FieldId; step: "countdown"; beat: 0 | 1 | 2 }
  | { phase: "playing"; field: FieldId; hud: StarCatchHud }
  | { phase: "finishing"; local: Result; retrying: boolean }
  | { phase: "result"; placed: StarCatchPlaced; from: "round" | "claim"; local: Result | null }
  | {
      phase: "name";
      placed: StarCatchPlaced;
      from: "round" | "claim";
      local: Result | null;
      saving: boolean;
      failed: "invalid" | "failed" | null;
    }
  | { phase: "claiming" }
  | {
      phase: "board";
      range: BoardRange;
      board: StarCatchBoard | "loading" | "failed";
      back: "result" | null;
      hiding: "idle" | "saving" | "failed";
    }
  | { phase: "error"; error: StarCatchError; local: Result | null };

export type StarCatchCue =
  | { type: "beat"; beat: 0 | 1 | 2 }
  | { type: "go" }
  | { type: "count"; secondsLeft: number }
  | { type: "end" };

export interface StarCatchFrame {
  t: number;
  round: Round;
  events: SimEvent[];
  cues: StarCatchCue[];
}

export interface StarCatchStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): StarCatchSnapshot;
  getServerSnapshot(): StarCatchSnapshot;
  open(): void;
  showHowTo(): void;
  closeHowTo(): void;
  dismiss(): void;
  start(rect: ViewRect): void;
  setRect(rect: ViewRect): void;
  pointerDown(clientX: number, clientY: number, timeStamp: number): SimEvent | null;
  frame(): StarCatchFrame | null;
  leave(): void;
  retry(rect?: ViewRect): void;
  openBoard(range: BoardRange): void;
  closeBoard(): void;
  setHidden(hidden: boolean): void;
  claim(): void;
  saveName(first: string, last: string): void;
  skipName(): void;
  editName(): void;
  playAgain(rect?: ViewRect): void;
  dispose(): void;
}

export const PENDING_KEY = "mp.star-catch.pending";
export const COUNTDOWN_MS = 1500;
export const BEAT_MS = 500;
export const END_GRACE_MS = 50;
export const REPLY_TIMEOUT_MS = 8000;
export const LEAVE_ARM_MS = 3000;
export const SAVE_WINDOW_MS = 55000;
export const SAVE_BACKOFF_MS: readonly number[] = [1000, 2000, 4000, 8000];
export const FINISH_TIMEOUT_MS = 12000;
export const LAST_ATTEMPT_GAP_MS = 2000;
export const PENDING_SKEW_MS = 5000;
export const EPOCH_STAMP_MS = 1000;
export const TAP_CLAMP_MS = 40;
export const TAP_LATE_MS = 250;

function catchesAt(round: Round, t: number, x: number, y: number): boolean {
  if (!tapAllowed(round, t, x, y)) return false;
  for (const s of round.stars) {
    if (s.spawnMs > t) break;
    if (round.caught[s.index] || s.endMs <= t) continue;
    if (touch(round, s, t, x, y)[0] >= 0) return true;
  }
  return false;
}
export const COUNT_FROM_S = 5;

interface Pending {
  v: number;
  runId: string;
  seed: number;
  field: FieldId;
  taps: number[];
  endedAt: number;
}

interface Live {
  runId: string;
  seed: number;
  field: FieldId;
  round: Round;
  taps: number[];
  replyAt: number;
  t0: number;
  started: boolean;
  sent: number;
  counted: number;
  best: number | null;
  leaveArmed: boolean;
}

interface Saving {
  runId: string;
  taps: number[];
  local: Result;
  deadline: number;
  inFlight: number;
  calls: number;
  lastSentAt: number;
  attempt: number;
  manual: boolean;
}

type TimerName = "reply" | "beat1" | "beat2" | "go" | "end" | "second" | "leave" | "wait" | "window" | "finish";

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HIDDEN: StarCatchSnapshot = { phase: "hidden" };

function isInt(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v);
}

function validRect(r: ViewRect | undefined | null): r is ViewRect {
  return (
    !!r &&
    (r.field === "wide" || r.field === "tall") &&
    Number.isFinite(r.s) &&
    r.s > 0 &&
    Number.isFinite(r.ox) &&
    Number.isFinite(r.oy)
  );
}

function sameHud(a: StarCatchHud, b: StarCatchHud): boolean {
  return (
    a.stardust === b.stardust &&
    a.combo === b.combo &&
    a.mult === b.mult &&
    (a.step === b.step || (!!a.step && !!b.step && a.step.done === b.step.done && a.step.size === b.step.size)) &&
    a.rushUntil === b.rushUntil &&
    a.secondsLeft === b.secondsLeft &&
    a.rainbows.length === b.rainbows.length &&
    a.rainbows.every((p, i) => p === b.rainbows[i]) &&
    a.best === b.best &&
    a.bestPassed === b.bestPassed &&
    a.leaveArmed === b.leaveArmed
  );
}

function comboStep(combo: number): { done: number; size: number } | null {
  let from = 0;
  for (const step of RULES.combo.steps) {
    if (step > combo) return { done: combo - from, size: step - from };
    from = step;
  }
  return null;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function intOrNull(v: unknown): boolean {
  return v === null || isInt(v);
}

function intOrAbsent(v: unknown): boolean {
  return v === undefined || isInt(v);
}

function isPerKind(v: unknown): boolean {
  return isObj(v) && isInt(v.star) && isInt(v.gold) && isInt(v.rainbow) && intOrAbsent(v.turquoise);
}

const RESULT_INTS = ["score", "catchScore", "steadyAim", "sweep", "rainbowLoss", "emptyTaps", "nearMisses", "bestCombo", "taps"];

export function isResult(v: unknown): v is Result {
  return (
    isObj(v) &&
    RESULT_INTS.every((k) => isInt(v[k])) &&
    intOrAbsent(v.turquoiseTaps) &&
    isPerKind(v.caught) &&
    isPerKind(v.escaped) &&
    isPerKind(v.spawned)
  );
}

type Kinds = Result["caught"];
type Older = Omit<Result, "turquoiseTaps" | "caught" | "escaped" | "spawned"> & {
  turquoiseTaps?: number;
  caught: Omit<Kinds, "turquoise"> & { turquoise?: number };
  escaped: Omit<Kinds, "turquoise"> & { turquoise?: number };
  spawned: Omit<Kinds, "turquoise"> & { turquoise?: number };
};

const kinds = (k: Older["caught"]): Kinds => ({ ...k, turquoise: k.turquoise ?? 0 });

function withTurquoise<T extends StarCatchPlaced>(placed: T): T {
  const r: Older = placed.result;
  const whole = [r.caught, r.escaped, r.spawned].every((k) => k.turquoise !== undefined) && r.turquoiseTaps !== undefined;
  if (whole) return placed;
  return {
    ...placed,
    result: { ...r, turquoiseTaps: r.turquoiseTaps ?? 0, caught: kinds(r.caught), escaped: kinds(r.escaped), spawned: kinds(r.spawned) },
  };
}

function isWeek(v: unknown): boolean {
  if (v === null) return true;
  if (!isObj(v) || !isInt(v.rank) || !isInt(v.best)) return false;
  return v.above === null || (isObj(v.above) && typeof v.above.name === "string" && isInt(v.above.score));
}

export function isPlaced(v: unknown): v is StarCatchPlaced {
  if (!isObj(v) || !isResult(v.result) || typeof v.guest !== "boolean" || typeof v.notCustomer !== "boolean") return false;
  if (!isObj(v.best) || !intOrNull(v.best.before) || typeof v.best.isNew !== "boolean") return false;
  if (!isWeek(v.week)) return false;
  if (v.wouldRank !== null && !(isObj(v.wouldRank) && isInt(v.wouldRank.week) && isInt(v.wouldRank.all))) return false;
  return (
    (v.shownAs === null || typeof v.shownAs === "string") &&
    typeof v.needsName === "boolean" &&
    typeof v.onBoard === "boolean"
  );
}

function isViewer(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (v.kind === "guest" || v.kind === "not_customer") return true;
  return v.kind === "customer" && (v.shownAs === null || typeof v.shownAs === "string") && typeof v.hidden === "boolean";
}

function isBoard(v: unknown, range: BoardRange): v is StarCatchBoard {
  return (
    isObj(v) &&
    isViewer(v.viewer) &&
    v.range === range &&
    Array.isArray(v.rows) &&
    v.rows.every(
      (row: unknown) =>
        isObj(row) &&
        isInt(row.rank) &&
        typeof row.name === "string" &&
        isInt(row.score) &&
        typeof row.you === "boolean",
    ) &&
    isInt(v.players) &&
    intOrNull(v.best) &&
    intOrNull(v.wouldRank) &&
    typeof v.resetsAt === "string"
  );
}

function isSeed(v: unknown): v is number {
  return isInt(v) && v >= 0 && v <= 0xffffffff;
}

function isTapList(v: unknown): v is number[] {
  return (
    Array.isArray(v) &&
    v.length % 3 === 0 &&
    v.length <= RULES.maxTaps * 3 &&
    v.every((n) => typeof n === "number" && Number.isSafeInteger(n))
  );
}

function parsePending(raw: string | null, epoch: number): (Pending & { local: Result }) | null {
  if (!raw) return null;
  try {
    const p: unknown = JSON.parse(raw);
    if (!isObj(p)) return null;
    if (p.v !== SIM_VERSION || typeof p.runId !== "string" || !RUN_ID.test(p.runId)) return null;
    if (!isSeed(p.seed) || (p.field !== "wide" && p.field !== "tall") || !isTapList(p.taps)) return null;
    if (typeof p.endedAt !== "number" || !Number.isFinite(p.endedAt) || p.endedAt > epoch + PENDING_SKEW_MS) return null;
    const played = replay(RULES, p.seed, p.field, p.taps);
    if (!played) return null;
    return { v: p.v, runId: p.runId, seed: p.seed, field: p.field, taps: p.taps, endedAt: p.endedAt, local: played.result };
  } catch {
    return null;
  }
}

function call<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve) => resolve(fn()));
}

export function createStarCatchStore(deps: StarCatchDeps): StarCatchStore {
  let snap: StarCatchSnapshot = HIDDEN;
  const listeners = new Set<() => void>();
  const timers = new Map<TimerName, unknown>();
  let rect: ViewRect | null = null;
  let knownBest: number | null = null;
  let bestAsked = false;
  let live: Live | null = null;
  let saving: Saving | null = null;
  let lastResult: Extract<StarCatchSnapshot, { phase: "result" }> | null = null;
  let cues: StarCatchCue[] = [];
  let token = 0;
  let startTok = 0;
  let claimTok = 0;
  let boardTok = 0;
  let nameTok = 0;
  let hideTok = 0;
  let disposed = false;

  function report(e: unknown): void {
    console.error("[star-catch] store failed:", e instanceof Error ? e.message : String(e));
  }

  function set(next: StarCatchSnapshot): void {
    if (next === snap) return;
    snap = next;
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch (e) {
        report(e);
      }
    }
  }

  function setT(name: TimerName, ms: number, fn: () => void): void {
    clrT(name);
    try {
      timers.set(
        name,
        deps.setTimer(
          () => {
            timers.delete(name);
            safe(fn);
          },
          Math.max(0, ms),
        ),
      );
    } catch (e) {
      report(e);
    }
  }

  function clrT(name: TimerName): void {
    if (!timers.has(name)) return;
    const handle = timers.get(name);
    timers.delete(name);
    try {
      deps.clearTimer(handle);
    } catch (e) {
      report(e);
    }
  }

  function clearAll(): void {
    for (const name of [...timers.keys()]) clrT(name);
  }

  function safe(fn: () => void): void {
    try {
      fn();
    } catch (e) {
      report(e);
    }
  }

  function guard<A extends unknown[], R>(fn: (...args: A) => R, fallback: R): (...args: A) => R {
    return (...args: A) => {
      if (disposed) return fallback;
      try {
        return fn(...args);
      } catch (e) {
        report(e);
        return fallback;
      }
    };
  }

  function readPending(): (Pending & { local: Result }) | null {
    try {
      return parsePending(deps.storage?.getItem(PENDING_KEY) ?? null, deps.epoch());
    } catch {
      return null;
    }
  }

  function writePending(p: Pending): void {
    try {
      deps.storage?.setItem(PENDING_KEY, JSON.stringify(p));
    } catch (e) {
      report(e);
    }
  }

  function removePending(runId: string | null): void {
    try {
      if (runId !== null) {
        const p = readPending();
        if (p && p.runId !== runId) return;
      }
      deps.storage?.removeItem(PENDING_KEY);
    } catch (e) {
      report(e);
    }
  }

  function reset(): void {
    clearAll();
    token += 1;
    startTok = 0;
    claimTok = 0;
    boardTok = 0;
    nameTok = 0;
    hideTok = 0;
    live = null;
    saving = null;
    lastResult = null;
    cues = [];
  }

  function toHidden(): void {
    reset();
    set(HIDDEN);
  }

  function malformed(): void {
    console.error("[star-catch] malformed reply");
  }

  function fixedField(): FieldId | null {
    if (snap.phase === "starting" || snap.phase === "playing") return snap.field;
    return null;
  }

  function fail(error: StarCatchError, local: Result | null = null): void {
    set({ phase: "error", error, local });
  }

  function noteBest(placed: StarCatchPlaced): void {
    const known = [placed.best.before, placed.result.score > 0 ? placed.result.score : null, knownBest].filter(
      (v): v is number => v !== null,
    );
    knownBest = known.length > 0 ? Math.max(...known) : null;
  }

  function hud(l: Live): StarCatchHud {
    const r = l.round;
    const t = Math.min(RULES.durationMs, Math.max(0, Math.floor(deps.now() - l.t0)));
    const rainbows: RainbowPip[] = [];
    for (const s of r.stars) {
      if (s.kind !== "rainbow") continue;
      rainbows.push(r.caught[s.index] ? "caught" : s.endMs <= r.now ? "away" : "pending");
    }
    return {
      stardust: r.catchScore,
      combo: r.combo,
      mult: multiplier(RULES, r.combo),
      step: comboStep(r.combo),
      rushUntil: r.rushUntil,
      secondsLeft: Math.ceil((RULES.durationMs - t) / 1000),
      rainbows,
      best: l.best,
      bestPassed: l.best !== null && r.catchScore > l.best,
      leaveArmed: l.leaveArmed,
    };
  }

  function refreshHud(): void {
    if (!live || snap.phase !== "playing") return;
    const next = hud(live);
    if (sameHud(snap.hud, next)) return;
    set({ phase: "playing", field: live.field, hud: next });
  }

  function sync(advanceRound: boolean): void {
    const l = live;
    if (!l) return;
    const now = deps.now();
    if (snap.phase === "starting" && snap.step === "countdown") {
      if (now < l.t0) {
        const beat = Math.min(2, Math.max(0, Math.floor((now - l.replyAt) / BEAT_MS))) as 0 | 1 | 2;
        if (beat > snap.beat) {
          cues.push({ type: "beat", beat });
          set({ phase: "starting", field: l.field, step: "countdown", beat });
        }
        return;
      }
      l.started = true;
      cues.push({ type: "go" });
      set({ phase: "playing", field: l.field, hud: hud(l) });
    }
    if (snap.phase !== "playing") return;
    const t = now - l.t0;
    if (t >= RULES.durationMs) {
      finishRound();
      return;
    }
    if (advanceRound) advance(l.round, Math.floor(t));
    refreshHud();
    if (!timers.has("second")) {
      const next = l.t0 + (Math.floor(Math.max(0, t) / 1000) + 1) * 1000;
      setT("second", next - now, () => sync(true));
    }
  }

  function begin(r: ViewRect): void {
    reset();
    rect = r;
    const field = r.field;
    const my = ++token;
    startTok = my;
    set({ phase: "starting", field, step: "request" });
    setT("reply", REPLY_TIMEOUT_MS, () => {
      if (startTok !== my) return;
      startTok = 0;
      fail("start");
    });
    call(() => deps.actions.start({ field, sim: SIM_VERSION, lang: deps.lang })).then(
      (reply) => safe(() => onStart(my, field, reply)),
      () => safe(() => onStart(my, field, { state: "unavailable" })),
    );
  }

  function onStart(my: number, field: FieldId, reply: StarCatchStartReply): void {
    if (my !== startTok || snap.phase !== "starting") return;
    startTok = 0;
    clrT("reply");
    switch (reply?.state) {
      case "started": {
        if (reply.field !== field || reply.durationMs !== RULES.durationMs) return fail("stale");
        if (typeof reply.runId !== "string" || !isSeed(reply.seed) || !intOrNull(reply.best)) {
          malformed();
          return fail("start");
        }
        if (!rect || rect.field !== field) return fail("start");
        if (reply.best !== null) knownBest = reply.best;
        const now = deps.now();
        live = {
          runId: reply.runId,
          seed: reply.seed,
          field,
          round: createRound(RULES, reply.seed, field),
          taps: [],
          replyAt: now,
          t0: now + COUNTDOWN_MS,
          started: false,
          sent: 0,
          counted: COUNT_FROM_S + 1,
          best: knownBest,
          leaveArmed: false,
        };
        cues = [{ type: "beat", beat: 0 }];
        set({ phase: "starting", field, step: "countdown", beat: 0 });
        const tick = () => sync(false);
        setT("beat1", BEAT_MS, tick);
        setT("beat2", 2 * BEAT_MS, tick);
        setT("go", COUNTDOWN_MS, tick);
        setT("end", COUNTDOWN_MS + RULES.durationMs + END_GRACE_MS, tick);
        return;
      }
      case "stale":
        return fail("stale");
      case "busy":
        return fail("rest");
      case "off":
        return fail("off");
      case "rejected":
      case "unavailable":
        return fail("start");
      default:
        return unknownState(reply, () => fail("start"));
    }
  }

  function unknownState(reply: never, fallback: () => void): void {
    void reply;
    malformed();
    fallback();
  }

  function finishRound(): void {
    const l = live;
    if (!l || l.round.ended) return;
    for (const name of ["beat1", "beat2", "go", "end", "second", "leave"] as const) clrT(name);
    l.leaveArmed = false;
    const local = end(l.round);
    cues.push({ type: "end" });
    const taps = l.taps.slice();
    writePending({ v: SIM_VERSION, runId: l.runId, seed: l.seed, field: l.field, taps, endedAt: deps.epoch() });
    beginSaving(l.runId, taps, local, deps.now() + SAVE_WINDOW_MS);
  }

  function beginSaving(runId: string, taps: number[], local: Result, deadline: number): void {
    const s: Saving = {
      runId,
      taps,
      local,
      deadline,
      inFlight: 0,
      calls: 0,
      lastSentAt: -Infinity,
      attempt: 0,
      manual: false,
    };
    saving = s;
    set({ phase: "finishing", local, retrying: false });
    setT("window", deadline - deps.now(), () => {
      if (saving !== s || snap.phase !== "finishing" || s.manual) return;
      clrT("wait");
      fail("save", s.local);
    });
    send(s);
  }

  function send(s: Saving): void {
    if (saving !== s || s.inFlight) return;
    const id = ++s.calls;
    s.inFlight = id;
    s.lastSentAt = deps.now();
    clrT("wait");
    setT("finish", FINISH_TIMEOUT_MS, () => {
      if (s.inFlight !== id) return;
      s.inFlight = 0;
      failedAttempt(s);
    });
    call(() => deps.actions.finish({ runId: s.runId, taps: s.taps.slice() })).then(
      (reply) => safe(() => onFinish(s, id, reply)),
      () => safe(() => onFinish(s, id, { state: "unavailable" })),
    );
  }

  function settle(s: Saving): void {
    removePending(s.runId);
    if (saving !== s) return;
    saving = null;
    for (const name of ["wait", "window", "finish"] as const) clrT(name);
  }

  function onFinish(s: Saving, id: number, reply: StarCatchFinishReply): void {
    const latest = s.inFlight === id;
    if (latest) {
      s.inFlight = 0;
      if (saving === s) clrT("finish");
    }
    const current = saving === s && (snap.phase === "finishing" || (snap.phase === "error" && snap.error === "save"));
    const failed = () => {
      if (latest && current) failedAttempt(s);
    };
    switch (reply?.state) {
      case "done": {
        if (!isPlaced(reply)) {
          malformed();
          return failed();
        }
        settle(s);
        if (!current) return;
        if (reply.result.score !== s.local.score) console.warn("[star-catch] verdict mismatch");
        noteBest(reply);
        const placed = withTurquoise(reply);
        if (placed.needsName) {
          set({ phase: "name", placed, from: "round", local: s.local, saving: false, failed: null });
        } else {
          set({ phase: "result", placed, from: "round", local: s.local });
        }
        return;
      }
      case "rejected":
      case "expired":
      case "stale":
        if (!latest) return;
        settle(s);
        if (current) fail(reply.state === "rejected" ? "refused" : reply.state === "expired" ? "save-gone" : "stale", s.local);
        return;
      case "unavailable":
        return failed();
      default:
        return unknownState(reply, failed);
    }
  }

  function failedAttempt(s: Saving): void {
    if (saving !== s) return;
    if (s.manual) {
      s.manual = false;
      fail("save", s.local);
      return;
    }
    if (snap.phase !== "finishing") return;
    const delay = SAVE_BACKOFF_MS[Math.min(s.attempt, SAVE_BACKOFF_MS.length - 1)];
    s.attempt += 1;
    if (snap.retrying !== true) set({ phase: "finishing", local: s.local, retrying: true });
    const now = deps.now();
    if (now + delay < s.deadline) {
      setT("wait", delay, () => send(s));
      return;
    }
    const last = Math.max(now, s.deadline - FINISH_TIMEOUT_MS);
    if (last < s.deadline && last - s.lastSentAt >= LAST_ATTEMPT_GAP_MS) setT("wait", last - now, () => send(s));
  }

  function manualRetry(s: Saving): void {
    s.manual = true;
    set({ phase: "finishing", local: s.local, retrying: true });
    send(s);
  }

  function online(): void {
    const s = saving;
    if (!s || s.inFlight) return;
    if (snap.phase === "finishing" || (snap.phase === "error" && snap.error === "save")) send(s);
  }

  function loadBoard(range: BoardRange, back: "result" | null): void {
    const my = ++token;
    boardTok = my;
    hideTok = 0;
    set({ phase: "board", range, board: "loading", back, hiding: "idle" });
    const failed = () => {
      if (boardTok !== my || snap.phase !== "board") return;
      boardTok = 0;
      clrT("reply");
      set({ ...snap, board: "failed" });
    };
    setT("reply", REPLY_TIMEOUT_MS, failed);
    call(() => deps.actions.board({ range })).then(
      (reply) =>
        safe(() => {
          if (boardTok !== my || snap.phase !== "board") return;
          switch (reply?.state) {
            case "ok":
              if (!isBoard(reply, range)) {
                malformed();
                return failed();
              }
              boardTok = 0;
              clrT("reply");
              if (reply.best !== null) knownBest = reply.best;
              set({ ...snap, board: reply });
              return;
            case "rejected":
            case "unavailable":
              return failed();
            default:
              return unknownState(reply, failed);
          }
        }),
      () => safe(failed),
    );
  }

  function askBest(): void {
    if (bestAsked) return;
    bestAsked = true;
    call(() => deps.actions.board({ range: "all" })).then(
      (reply) =>
        safe(() => {
          if (reply?.state !== "ok" || !isBoard(reply, "all")) {
            bestAsked = false;
            return;
          }
          if (reply.best === null) return;
          knownBest = reply.best;
          if ((snap.phase === "invited" || snap.phase === "howto") && snap.best !== reply.best) {
            set({ ...snap, best: reply.best });
          }
        }),
      () => {
        bestAsked = false;
      },
    );
  }

  function runClaim(): void {
    reset();
    const my = ++token;
    claimTok = my;
    set({ phase: "claiming" });
    const failed = () => {
      if (claimTok !== my || snap.phase !== "claiming") return;
      claimTok = 0;
      clrT("reply");
      fail("claim");
    };
    setT("reply", REPLY_TIMEOUT_MS, failed);
    call(() => deps.actions.claim({ lang: deps.lang })).then(
      (reply) =>
        safe(() => {
          if (claimTok !== my || snap.phase !== "claiming") return;
          switch (reply?.state) {
            case "claimed": {
              if (!isPlaced(reply) || !isInt(reply.moved)) {
                malformed();
                return failed();
              }
              claimTok = 0;
              clrT("reply");
              noteBest(reply);
              const placed = withTurquoise(reply);
              if (placed.needsName) {
                set({ phase: "name", placed, from: "claim", local: null, saving: false, failed: null });
              } else {
                set({ phase: "result", placed, from: "claim", local: null });
              }
              return;
            }
            case "nothing":
              claimTok = 0;
              clrT("reply");
              loadBoard("week", null);
              return;
            case "signed_out":
              toHidden();
              return;
            case "unavailable":
              return failed();
            default:
              return unknownState(reply, failed);
          }
        }),
      () => safe(failed),
    );
  }

  function doSaveName(first: string, last: string): void {
    if (snap.phase !== "name" || snap.saving) return;
    const name = deps.actions.name;
    if (!name) {
      set({ ...snap, failed: "failed" });
      return;
    }
    const my = ++token;
    nameTok = my;
    const base = snap;
    set({ ...base, saving: true, failed: null });
    const failed = (why: "invalid" | "failed") => {
      if (nameTok !== my || snap.phase !== "name") return;
      nameTok = 0;
      clrT("reply");
      set({ ...base, saving: false, failed: why });
    };
    setT("reply", REPLY_TIMEOUT_MS, () => failed("failed"));
    call(() => name({ first: String(first ?? ""), last: String(last ?? "") })).then(
      (reply) =>
        safe(() => {
          if (nameTok !== my || snap.phase !== "name") return;
          switch (reply?.state) {
            case "saved":
              if (typeof reply.shownAs !== "string" || !isWeek(reply.week) || typeof reply.onBoard !== "boolean") {
                malformed();
                return failed("failed");
              }
              nameTok = 0;
              clrT("reply");
              set({
                phase: "result",
                placed: { ...base.placed, shownAs: reply.shownAs, week: reply.week, onBoard: reply.onBoard, needsName: false },
                from: base.from,
                local: base.local,
              });
              return;
            case "invalid":
              return failed("invalid");
            case "signed_out":
            case "not_customer":
            case "unavailable":
              return failed("failed");
            default:
              return unknownState(reply, () => failed("failed"));
          }
        }),
      () => safe(() => failed("failed")),
    );
  }

  function doSetHidden(hidden: boolean): void {
    if (snap.phase !== "board" || typeof snap.board !== "object" || snap.hiding === "saving") return;
    const hide = deps.actions.hide;
    if (!hide) {
      set({ ...snap, hiding: "failed" });
      return;
    }
    const my = ++token;
    hideTok = my;
    const { range, back } = snap;
    set({ ...snap, hiding: "saving" });
    const failed = () => {
      if (hideTok !== my || snap.phase !== "board") return;
      hideTok = 0;
      clrT("reply");
      set({ ...snap, hiding: "failed" });
    };
    setT("reply", REPLY_TIMEOUT_MS, failed);
    call(() => hide({ hidden: hidden === true })).then(
      (reply) =>
        safe(() => {
          if (hideTok !== my || snap.phase !== "board") return;
          switch (reply?.state) {
            case "saved":
              if (typeof reply.hidden !== "boolean") {
                malformed();
                return failed();
              }
              hideTok = 0;
              clrT("reply");
              loadBoard(range, back);
              return;
            case "rejected":
            case "signed_out":
            case "not_customer":
            case "unavailable":
              return failed();
            default:
              return unknownState(reply, failed);
          }
        }),
      () => safe(failed),
    );
  }

  function inField(x: number, y: number, field: FieldId): boolean {
    const { w, h } = FIELDS[field];
    return x >= 0 && x <= w && y >= 0 && y <= h;
  }

  const store: StarCatchStore = {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snap,
    getServerSnapshot: () => HIDDEN,
    open: guard(() => {
      if (snap.phase !== "hidden") return;
      set({ phase: "invited", best: knownBest });
      askBest();
    }, undefined),
    showHowTo: guard(() => {
      if (snap.phase === "invited") set({ phase: "howto", best: snap.best });
    }, undefined),
    closeHowTo: guard(() => {
      if (snap.phase === "howto") set({ phase: "invited", best: snap.best });
    }, undefined),
    dismiss: guard(() => {
      if (snap.phase === "hidden" || snap.phase === "playing" || snap.phase === "finishing") return;
      toHidden();
    }, undefined),
    start: guard((r: ViewRect) => {
      if (snap.phase !== "invited" && snap.phase !== "howto") return;
      if (!validRect(r)) return;
      begin(r);
    }, undefined),
    setRect: guard((r: ViewRect) => {
      if (!validRect(r)) return;
      const fixed = fixedField();
      if (fixed !== null && r.field !== fixed) return;
      rect = r;
    }, undefined),
    pointerDown: guard((clientX: number, clientY: number, timeStamp: number): SimEvent | null => {
      if (snap.phase !== "playing" || !live || !rect) return null;
      sync(false);
      const l = live;
      if (snap.phase !== "playing" || !l) return null;
      const now = deps.now();
      const stamp =
        Number.isFinite(timeStamp) && Math.abs(timeStamp - now) <= EPOCH_STAMP_MS ? Math.min(timeStamp, now) : now;
      const ev = Math.floor(stamp - l.t0);
      const p = viewToField(rect, clientX, clientY);
      if (!inField(p.x, p.y, l.field)) return null;
      const r = l.round;
      if (ev < r.lockUntil) return null;
      const t = Math.max(ev, r.now, r.lastTapMs + RULES.minTapGapMs);
      const late = t - ev;
      if (late > TAP_LATE_MS) return null;
      if (late > TAP_CLAMP_MS && !catchesAt(r, t, p.x, p.y)) return null;
      if (!tap(r, t, p.x, p.y)) return null;
      l.taps.push(t, p.x, p.y);
      const event = r.events[r.events.length - 1];
      refreshHud();
      return event;
    }, null),
    frame: guard((): StarCatchFrame | null => {
      if (!live) return null;
      const counting = snap.phase === "starting" && snap.step === "countdown";
      if (!counting && snap.phase !== "playing" && snap.phase !== "finishing") return null;
      sync(true);
      const l = live;
      if (!l) return null;
      const raw = deps.now() - l.t0;
      if (snap.phase === "playing") {
        const left = Math.ceil((RULES.durationMs - Math.floor(raw)) / 1000);
        if (left <= COUNT_FROM_S && left < l.counted) {
          l.counted = left;
          cues.push({ type: "count", secondsLeft: left });
        }
      }
      const t = l.round.ended ? RULES.durationMs : Math.min(raw, RULES.durationMs);
      const events = l.round.events.slice(l.sent);
      l.sent = l.round.events.length;
      const out = cues;
      cues = [];
      return { t, round: l.round, events, cues: out };
    }, null),
    leave: guard(() => {
      if (snap.phase !== "playing" || !live) return;
      sync(false);
      const l = live;
      if (snap.phase !== "playing" || !l) return;
      if (!l.leaveArmed) {
        l.leaveArmed = true;
        setT("leave", LEAVE_ARM_MS, () => {
          if (live !== l) return;
          l.leaveArmed = false;
          sync(false);
          refreshHud();
        });
        refreshHud();
        return;
      }
      toHidden();
    }, undefined),
    retry: guard((r?: ViewRect) => {
      if (snap.phase === "board" && snap.board === "failed") {
        loadBoard(snap.range, snap.back);
        return;
      }
      if (snap.phase !== "error") return;
      switch (snap.error) {
        case "start":
        case "rest":
          if (validRect(r)) {
            begin(r);
            return;
          }
          reset();
          set({ phase: "invited", best: knownBest });
          askBest();
          return;
        case "stale":
          deps.reload();
          return;
        case "save":
          if (saving) manualRetry(saving);
          return;
        case "claim":
          runClaim();
          return;
        case "off":
        case "save-gone":
        case "refused":
          return;
        default:
          return unknownState(snap.error, () => undefined);
      }
    }, undefined),
    openBoard: guard((range: BoardRange) => {
      if (range !== "week" && range !== "all") return;
      if (snap.phase === "result") {
        lastResult = snap;
        loadBoard(range, "result");
        return;
      }
      if (snap.phase === "board") {
        loadBoard(range, snap.back);
        return;
      }
      if (snap.phase === "invited" || snap.phase === "howto") loadBoard(range, null);
    }, undefined),
    closeBoard: guard(() => {
      if (snap.phase !== "board") return;
      if (snap.back === "result" && lastResult) {
        const back = lastResult;
        boardTok = 0;
        hideTok = 0;
        clrT("reply");
        set(back);
        return;
      }
      toHidden();
    }, undefined),
    setHidden: guard((hidden: boolean) => doSetHidden(hidden), undefined),
    claim: guard(() => {
      if (snap.phase !== "hidden") return;
      runClaim();
    }, undefined),
    saveName: guard((first: string, last: string) => doSaveName(first, last), undefined),
    skipName: guard(() => {
      if (snap.phase !== "name") return;
      nameTok = 0;
      clrT("reply");
      set({ phase: "result", placed: { ...snap.placed, onBoard: false }, from: snap.from, local: snap.local });
    }, undefined),
    editName: guard(() => {
      if (snap.phase !== "result" || snap.placed.guest || !snap.placed.needsName) return;
      set({ phase: "name", placed: snap.placed, from: snap.from, local: snap.local, saving: false, failed: null });
    }, undefined),
    playAgain: guard((r?: ViewRect) => {
      const again =
        snap.phase === "result" ||
        snap.phase === "board" ||
        (snap.phase === "error" && (snap.error === "refused" || snap.error === "save-gone"));
      if (!again) return;
      if (validRect(r)) {
        begin(r);
        return;
      }
      reset();
      set({ phase: "invited", best: knownBest });
      askBest();
    }, undefined),
    dispose: () => {
      if (disposed) return;
      reset();
      disposed = true;
      listeners.clear();
      try {
        unsubscribeOnline?.();
      } catch (e) {
        report(e);
      }
    },
  };

  let unsubscribeOnline: (() => void) | void = undefined;
  try {
    unsubscribeOnline = deps.onOnline(() => safe(online));
  } catch (e) {
    report(e);
  }

  const pending = readPending();
  if (pending) {
    const age = Math.max(0, deps.epoch() - pending.endedAt);
    if (age < SAVE_WINDOW_MS) {
      safe(() => beginSaving(pending.runId, pending.taps, pending.local, deps.now() + SAVE_WINDOW_MS - age));
    } else {
      removePending(null);
    }
  } else {
    removePending(null);
  }

  return store;
}
