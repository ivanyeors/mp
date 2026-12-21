// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createRound, type Round, type SimEvent } from "@/lib/star-catch/round";
import { RULES } from "@/lib/star-catch/rules";
import type { StarCatchCue, StarCatchFrame } from "@/lib/star-catch/store";
import { fitField, type ViewRect } from "@/lib/star-catch/view";
import type { ExploreScene } from "../../explore-scene";
import { createBridge, createPool, type CalloutPool } from "../bridge";
import { COPY } from "../copy";
import { fakeScene } from "./fake-scene";

const SEED = 424242;
const RECT: ViewRect = fitField({ left: 0, top: 88, width: 1440, height: 560 }, "wide");

type Rig = ReturnType<typeof rig>;

function rig(opts: { reducedMotion?: boolean } = {}) {
  const fake = fakeScene();
  const scene = fake.create({} as never) as unknown as ExploreScene;
  const pool: CalloutPool = createPool();
  const live = document.createElement("div");
  pool.put("live")(live);
  const taps = Array.from({ length: 6 }, () => document.createElement("span"));
  const words = Array.from({ length: 2 }, () => document.createElement("span"));
  taps.forEach((el, i) => pool.putAt("taps", i)(el));
  words.forEach((el, i) => pool.putAt("words", i)(el));
  const round: Round = createRound(RULES, SEED, "wide");
  const queue: { t: number; events: SimEvent[]; cues: StarCatchCue[] }[] = [];
  let now = 1000;
  const next: { tap: SimEvent | null } = { tap: null };
  const store = {
    frame: (): StarCatchFrame | null => {
      const f = queue.shift();
      return f ? { t: f.t, round, events: f.events, cues: f.cues } : null;
    },
    pointerDown: vi.fn(() => next.tap),
  };
  const bridge = createBridge({
    store: store as never,
    scene: () => scene,
    rect: () => RECT,
    pool,
    reducedMotion: opts.reducedMotion ?? false,
    now: () => now,
  });
  const frame = (t: number, events: SimEvent[] = [], cues: StarCatchCue[] = []) => {
    now = 1000 + t;
    queue.push({ t, events, cues });
    bridge.frame();
  };
  const wordTexts = () => words.map((w) => w.textContent ?? "");
  return { fake, scene, pool, live, taps, words, round, store, bridge, frame, next, wordTexts, setNow: (t: number) => (now = 1000 + t) };
}

const firstOf = (r: Rig, kind: "star" | "gold" | "rainbow", from = 0) => r.round.stars.find((s) => s.kind === kind && s.spawnMs >= from)!;
const catchOf = (star: { index: number; kind: "star" | "gold" | "rainbow" }, t: number, combo = 1): SimEvent => ({
  type: "catch",
  t,
  tap: 0,
  star: star.index,
  kind: star.kind,
  points: RULES.kinds[star.kind].value,
  combo,
  mult: 1,
  rush: false,
  d2: 0,
});
const escapeOf = (star: { index: number; kind: "star" | "gold" | "rainbow" }, t: number): SimEvent => ({ type: "escape", t, star: star.index, kind: star.kind, combo: 0, mult: 1 });

let r: Rig;
beforeEach(() => {
  r = rig();
});

describe("bridge: catches", () => {
  it("a catch calls catchAt then absorb, both before the setStars that drops the caught star", () => {
    const s = firstOf(r, "star");
    const t = s.spawnMs + 300;
    r.frame(t);
    const before = r.fake.fx.setStars.mock.calls.at(-1)![0] as { id: number }[];
    expect(before.map((x) => x.id)).toContain(s.index);
    r.next.tap = catchOf(s, t + 10);
    r.bridge.tap(500, 300, 0);
    r.round.caught[s.index] = true;
    r.frame(t + 30);
    const catchAt = r.fake.fx.catchAt.mock.invocationCallOrder[0]!;
    const absorb = r.fake.fx.absorb.mock.invocationCallOrder[0]!;
    const drop = r.fake.fx.setStars.mock.invocationCallOrder.at(-1)!;
    expect(catchAt).toBeLessThan(absorb);
    expect(absorb).toBeLessThan(drop);
    expect(r.fake.fx.absorb).toHaveBeenCalledWith(s.index);
    const after = r.fake.fx.setStars.mock.calls.at(-1)![0] as { id: number }[];
    expect(after.map((x) => x.id)).not.toContain(s.index);
  });

  it("taps are ignored while the field does not fit: no store call, no effect", () => {
    const fake = fakeScene();
    const scene = fake.create({} as never) as unknown as ExploreScene;
    const store = { frame: () => null, pointerDown: vi.fn(() => null) };
    const bridge = createBridge({ store: store as never, scene: () => scene, rect: () => null, pool: createPool(), reducedMotion: false, now: () => 0 });
    expect(bridge.tap(10, 10, 0)).toBeNull();
    expect(store.pointerDown).not.toHaveBeenCalled();
    expect(fake.fx.miss).not.toHaveBeenCalled();
  });

  it("a rainbow's cue plays once, however many frames fall in its cue window", () => {
    const rainbows = r.round.stars.filter((s) => s.kind === "rainbow");
    for (const s of rainbows.slice(0, 2)) {
      for (let t = s.spawnMs - RULES.kinds.rainbow.cueMs; t < s.spawnMs; t += 50) r.frame(t);
    }
    expect(r.fake.fx.cue.mock.calls.filter((c: unknown[]) => c[2] === 2)).toHaveLength(2);
  });

  it("a gold star is announced by its own short cue, once, where it enters the field", () => {
    for (const g of r.round.stars.filter((s) => s.kind === "gold")) {
      for (let t = g.spawnMs - RULES.kinds.gold.cueMs; t < g.spawnMs; t += 40) r.frame(t);
    }
    const gold = r.fake.fx.cue.mock.calls.filter((c: unknown[]) => c[2] === 1) as [number, number, number][];
    expect(RULES.kinds.gold.cueMs).toBeGreaterThan(0);
    expect(gold).toHaveLength(5);
    for (const [x, y] of gold) {
      expect(x).toBeGreaterThanOrEqual(RECT.ox - 1e-9);
      expect(x).toBeLessThanOrEqual(RECT.ox + RECT.width + 1e-9);
      expect(y).toBeGreaterThanOrEqual(RECT.oy - 1e-9);
      expect(y).toBeLessThanOrEqual(RECT.oy + RECT.height + 1e-9);
    }
  });

  it("each kind is cued at its own lead: a gold star not before its shorter cue begins", () => {
    const longest = Math.max(...Object.values(RULES.kinds).map((k) => k.cueMs));
    const lead = RULES.kinds.gold.cueMs;
    expect(lead).toBeLessThan(longest);
    const goldCues = () => r.fake.fx.cue.mock.calls.filter((c: unknown[]) => c[2] === 1).length;
    const golds = r.round.stars.filter((s) => s.kind === "gold");
    golds.forEach((g, i) => {
      for (const t of [g.spawnMs - longest, g.spawnMs - Math.floor((longest + lead) / 2), g.spawnMs - lead - 1]) r.frame(t);
      expect(goldCues()).toBe(i);
      r.frame(g.spawnMs - lead);
      expect(goldCues()).toBe(i + 1);
    });
  });

  it("word callouts: at most two on screen, the newest replacing the oldest", () => {
    const g = firstOf(r, "gold");
    r.frame(g.spawnMs + 100);
    r.next.tap = catchOf(g, g.spawnMs + 100);
    r.bridge.tap(10, 10, 0);
    r.next.tap = { type: "near", t: g.spawnMs + 130, tap: 1, star: g.index, d2: 1 };
    r.bridge.tap(10, 10, 0);
    r.next.tap = { type: "near", t: g.spawnMs + 160, tap: 2, star: firstOf(r, "rainbow").index, d2: 1 };
    r.bridge.tap(10, 10, 0);
    expect(r.words).toHaveLength(2);
    expect(r.wordTexts().sort()).toEqual(["So close", "So close"]);
  });
});

describe("bridge: escapes", () => {
  it("a rainbow that gets away: the sheep sulks, the live region says so, and Got away shows", () => {
    const s = firstOf(r, "rainbow");
    r.frame(s.endMs - 50);
    r.frame(s.endMs + 10, [escapeOf(s, s.endMs)]);
    expect(r.fake.sheep.setState).toHaveBeenCalledWith("sulk");
    expect(r.live.textContent).toBe(COPY.live.away);
    expect(r.wordTexts()).toContain(COPY.call.away);
  });

  it("Got away is not shown for a rainbow that was just a So close", () => {
    const s = firstOf(r, "rainbow");
    r.frame(s.spawnMs + 50);
    r.next.tap = { type: "near", t: s.spawnMs + 60, tap: 0, star: s.index, d2: 1 };
    r.bridge.tap(10, 10, 0);
    for (const w of r.words) w.textContent = "";
    r.frame(s.endMs + 10, [escapeOf(s, s.endMs)]);
    expect(r.fake.sheep.setState).toHaveBeenCalledWith("sulk");
    expect(r.wordTexts()).not.toContain(COPY.call.away);
  });

  it("a plain star getting away does nothing", () => {
    const s = firstOf(r, "star");
    r.frame(s.endMs + 10, [escapeOf(s, s.endMs)]);
    expect(r.fake.sheep.setState).not.toHaveBeenCalledWith("sulk");
  });

  it("escapes delivered after the round ended play no effect: the cheer and the counting line stay", () => {
    const s = r.round.stars.filter((x) => x.kind === "rainbow").at(-1)!;
    r.frame(59_000);
    r.fake.sheep.setState.mockClear();
    r.round.ended = true;
    r.frame(60_000, [escapeOf(s, 60_000)], [{ type: "end" }]);
    expect(r.fake.sheep.setState).not.toHaveBeenCalledWith("sulk");
    expect(r.live.textContent).toBe(COPY.live.time);
    expect(r.wordTexts()).not.toContain(COPY.call.away);
  });

  it("under reduced motion a rainbow escape still asks the sheep to sulk (the sheep holds it still and returns to aim)", () => {
    const q = rig({ reducedMotion: true });
    const s = firstOf(q, "rainbow");
    q.frame(s.endMs + 10, [escapeOf(s, s.endMs)]);
    expect(q.fake.sheep.setState).toHaveBeenCalledWith("sulk");
  });
});

describe("bridge: beats and announcements", () => {
  it("the countdown beats, go, and the last five seconds' beats, the last one stronger", () => {
    r.frame(-1500, [], [{ type: "beat", beat: 0 }]);
    r.frame(-1000, [], [{ type: "beat", beat: 1 }]);
    r.frame(-500, [], [{ type: "beat", beat: 2 }]);
    r.frame(0, [], [{ type: "go" }]);
    expect(r.fake.fx.beat).toHaveBeenCalledTimes(3);
    expect(r.fake.fx.go).toHaveBeenCalledTimes(1);
    r.fake.fx.beat.mockClear();
    for (let left = 5; left >= 1; left -= 1) r.frame(60_000 - left * 1000, [], [{ type: "count", secondsLeft: left }]);
    expect(r.fake.fx.beat.mock.calls.map((c) => c[0])).toEqual([1, 1, 1, 1, 1.4]);
  });

  it("each live-region announcement: starting, 30 s, 10 s, rush, time", () => {
    r.frame(-1500, [], [{ type: "beat", beat: 0 }]);
    expect(r.live.textContent).toBe(COPY.live.starting);
    r.round.catchScore = 1230;
    r.frame(30_000);
    expect(r.live.textContent).toBe(COPY.live.half(1230));
    r.live.textContent = "";
    r.frame(30_200);
    expect(r.live.textContent).toBe("");
    r.frame(50_000);
    expect(r.live.textContent).toBe(COPY.live.ten);
    const s = firstOf(r, "rainbow");
    r.next.tap = catchOf(s, 50_100);
    r.bridge.tap(10, 10, 0);
    expect(r.live.textContent).toBe(COPY.live.rush);
    r.frame(60_000, [], [{ type: "end" }]);
    expect(r.live.textContent).toBe(COPY.live.time);
    expect(r.fake.fx.finish).toHaveBeenCalledTimes(1);
    expect(r.fake.fx.setStars).toHaveBeenLastCalledWith([]);
  });
});
