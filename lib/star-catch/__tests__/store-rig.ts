import type {
  StarCatchBoardReply,
  StarCatchClaimReply,
  StarCatchFinishReply,
  StarCatchHideReply,
  StarCatchNameReply,
  StarCatchPlaced,
  StarCatchStartReply,
} from "@/app/[lang]/explore/star-catch-actions";
import type { FieldId } from "../field";
import { replay, type Result } from "../round";
import { RULES } from "../rules";
import {
  createStarCatchStore,
  type BoardRange,
  type StarCatchSnapshot,
  type StarCatchStore,
} from "../store";
import { fitField, type ViewRect } from "../view";

export const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

export class Clock {
  t = 10_000;
  base = 1_800_000_000_000;
  private seq = 0;
  readonly timers = new Map<number, { at: number; seq: number; cb: () => void }>();
  now = () => this.t;
  epoch = () => this.base + this.t;
  setTimer = (cb: () => void, ms: number) => {
    const id = ++this.seq;
    this.timers.set(id, { at: this.t + ms, seq: id, cb });
    return id;
  };
  clearTimer = (h: unknown) => {
    this.timers.delete(h as number);
  };
  async advance(ms: number): Promise<void> {
    const target = this.t + ms;
    for (;;) {
      let due: [number, { at: number; seq: number; cb: () => void }] | null = null;
      for (const entry of this.timers) {
        if (entry[1].at > target) continue;
        if (!due || entry[1].at < due[1].at || (entry[1].at === due[1].at && entry[1].seq < due[1].seq)) due = entry;
      }
      if (!due) break;
      this.timers.delete(due[0]);
      this.t = Math.max(this.t, due[1].at);
      due[1].cb();
      await flush();
    }
    this.t = target;
    await flush();
  }
  pending(): number {
    return this.timers.size;
  }
}

export class Port<I, R> {
  readonly calls: { input: I; at: number; resolve(r: R): void; reject(e: unknown): void }[] = [];
  readonly inputs: I[] = [];
  auto: ((input: I) => R) | null = null;
  throwNow = false;
  constructor(private readonly clock: Clock) {}
  fn = (input: I): Promise<R> => {
    this.inputs.push(input);
    if (this.throwNow) throw new Error("thrown before a promise");
    const auto = this.auto;
    if (auto) return Promise.resolve().then(() => auto(input));
    return new Promise<R>((resolve, reject) => this.calls.push({ input, at: this.clock.t, resolve, reject }));
  };
  get count(): number {
    return this.inputs.length;
  }
  async reply(r: R): Promise<void> {
    const c = this.calls.shift();
    if (!c) throw new Error("no call waiting");
    c.resolve(r);
    await flush();
  }
  async answer(pick: (input: I, index: number) => boolean, r: R): Promise<void> {
    const i = this.calls.findIndex((c, index) => pick(c.input, index));
    if (i < 0) throw new Error("no such call waiting");
    const [c] = this.calls.splice(i, 1);
    c.resolve(r);
    await flush();
  }
  async replyLast(r: R): Promise<void> {
    const c = this.calls.pop();
    if (!c) throw new Error("no call waiting");
    c.resolve(r);
    await flush();
  }
  async fail(e: unknown = new Error("network")): Promise<void> {
    const c = this.calls.shift();
    if (!c) throw new Error("no call waiting");
    c.reject(e);
    await flush();
  }
}

export class MemoryStorage {
  readonly map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.has(k) ? (this.map.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

export const RUN_ID = "0b6f7a6e-5f2a-4c1e-9a43-1d2e3f4a5b6c";
export const RUN_B = "7c2d9e10-3b4a-4f5e-8d6c-0a1b2c3d4e5f";

export function rectFor(field: FieldId): ViewRect {
  return field === "wide"
    ? fitField({ left: 0, top: 100, width: 800, height: 400 }, "wide")
    : fitField({ left: 20, top: 80, width: 450, height: 600 }, "tall");
}

export function started(seed: number, field: FieldId = "wide", extra: Partial<StarCatchStartReply> = {}): StarCatchStartReply {
  return {
    state: "started",
    runId: RUN_ID,
    seed,
    field,
    durationMs: RULES.durationMs,
    guest: false,
    best: null,
    ...extra,
  } as StarCatchStartReply;
}

const WEEK = { rank: 3, best: 8800, above: { name: "Mei T.", score: 9000 } };

export function placed(result: Result, extra: Partial<StarCatchPlaced> = {}): StarCatchPlaced {
  return {
    result,
    guest: false,
    notCustomer: false,
    best: { before: null, isNew: true },
    week: WEEK,
    wouldRank: null,
    shownAs: "Ivan Y.",
    needsName: false,
    onBoard: true,
    ...extra,
  };
}

export function done(result: Result, extra: Partial<StarCatchPlaced> = {}): StarCatchFinishReply {
  return { state: "done", ...placed(result, extra) };
}

export function boardOk(range: BoardRange, best: number | null = null): StarCatchBoardReply {
  return {
    state: "ok",
    range,
    rows: [{ rank: 1, name: "Mei T.", score: 9420, you: false }],
    players: 1,
    best,
    wouldRank: null,
    resetsAt: "2026-12-21T00:00:00+08:00",
    viewer: { kind: "customer", shownAs: "Ivan Y.", hidden: false },
  };
}

export interface Rig {
  store: StarCatchStore;
  clock: Clock;
  storage: MemoryStorage;
  start: Port<{ field: FieldId; sim: number; lang: string }, StarCatchStartReply>;
  finish: Port<{ runId: string; taps: number[] }, StarCatchFinishReply>;
  claim: Port<{ lang: string }, StarCatchClaimReply>;
  board: Port<{ range: BoardRange }, StarCatchBoardReply>;
  name: Port<{ first: string; last: string }, StarCatchNameReply>;
  hide: Port<{ hidden: boolean }, StarCatchHideReply>;
  online(): Promise<void>;
  reloads: number;
  notified: number;
  snap(): StarCatchSnapshot;
}

export function rig(opts: { storage?: MemoryStorage; clock?: Clock; withName?: boolean; withHide?: boolean } = {}): Rig {
  const clock = opts.clock ?? new Clock();
  const storage = opts.storage ?? new MemoryStorage();
  const onlineCbs: (() => void)[] = [];
  const r = {
    clock,
    storage,
    start: new Port<{ field: FieldId; sim: number; lang: string }, StarCatchStartReply>(clock),
    finish: new Port<{ runId: string; taps: number[] }, StarCatchFinishReply>(clock),
    claim: new Port<{ lang: string }, StarCatchClaimReply>(clock),
    board: new Port<{ range: BoardRange }, StarCatchBoardReply>(clock),
    name: new Port<{ first: string; last: string }, StarCatchNameReply>(clock),
    hide: new Port<{ hidden: boolean }, StarCatchHideReply>(clock),
    reloads: 0,
    notified: 0,
  } as Omit<Rig, "store" | "online" | "snap">;
  const store = createStarCatchStore({
    actions: {
      start: r.start.fn,
      finish: r.finish.fn,
      claim: r.claim.fn,
      board: r.board.fn,
      ...(opts.withName ? { name: r.name.fn } : {}),
      ...(opts.withHide ? { hide: r.hide.fn } : {}),
    },
    lang: "en",
    now: clock.now,
    epoch: clock.epoch,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    storage,
    onOnline: (cb) => {
      onlineCbs.push(cb);
      return () => onlineCbs.splice(onlineCbs.indexOf(cb), 1);
    },
    reload: () => {
      full.reloads += 1;
    },
  });
  const full: Rig = {
    ...r,
    store,
    async online() {
      for (const cb of [...onlineCbs]) cb();
      await flush();
    },
    snap: () => store.getSnapshot(),
  };
  store.subscribe(() => {
    full.notified += 1;
  });
  return full;
}

export function serverFinish(seed: number, field: FieldId) {
  return (input: { runId: string; taps: number[] }): StarCatchFinishReply => {
    const played = replay(RULES, seed, field, input.taps);
    return played ? done(played.result) : { state: "rejected" };
  };
}

export async function toPlaying(r: Rig, seed: number, field: FieldId = "wide"): Promise<void> {
  r.store.open();
  await flush();
  r.store.start(rectFor(field));
  await r.start.reply(started(seed, field));
  await r.clock.advance(1500);
}
