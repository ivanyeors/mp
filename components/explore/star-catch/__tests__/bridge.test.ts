// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createRound, type Round, type SimEvent } from "@/lib/star-catch/round";
import { RULES, type StarKind } from "@/lib/star-catch/rules";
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
  const mash = document.createElement("span");
  const count = document.createElement("span");
  pool.put("mash")(mash);
  pool.put("count")(count);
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
  return { fake, scene, pool, live, taps, words, mash, count, round, store, bridge, frame, next, wordTexts, setNow: (t: number) => (now = 1000 + t) };
}

const firstOf = (r: Rig, kind: StarKind, from = 0) => r.round.stars.find((s) => s.kind === kind && s.spawnMs >= from)!;
const catchOf = (star: { index: number; kind: StarKind }, t: number, combo = 1, hits = 1): SimEvent => ({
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
  hits,
});
const escapeOf = (star: { index: number; kind: StarKind }, t: number): SimEvent => ({ type: "escape", t, star: star.index, kind: star.kind, combo: 0, mult: 1 });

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

describe("bridge: word callouts while mashing", () => {
  it("a word that lands where one is still showing replaces it in place, so combo steps taken by mashing never stack", () => {
    const s = firstOf(r, "turquoise");
    const t = s.spawnMs + 800;
    r.frame(t);
    for (let i = 1; i <= 13; i += 1) {
      r.round.hits[s.index] = i;
      r.next.tap = catchOf(s, t + i * 60, i, i);
      r.bridge.tap(400, 300, 0);
      r.setNow(t + i * 60);
    }
    const shown = r.words.filter((w) => (w.textContent ?? "") !== "");
    expect(shown.map((w) => w.textContent)).toEqual([COPY.call.combo(3)]);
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

describe("bridge: turquoise stars", () => {
  const HITS = RULES.kinds.turquoise.hits;
  const mashTo = (q: Rig, s: { index: number; kind: StarKind }, t: number, n: number) => {
    for (let i = 1; i <= n; i += 1) {
      q.round.hits[s.index] = i;
      q.next.tap = catchOf(s, t + i * 100, i, i);
      q.bridge.tap(400 + i, 300, 0);
    }
  };

  it("each tap short of the last nudges the star and replays one small +n, with no word, no absorb and nothing said", () => {
    const s = firstOf(r, "turquoise");
    const t = s.spawnMs + 800;
    r.frame(t);
    r.live.textContent = "";
    mashTo(r, s, t, 12);
    expect(r.fake.fx.nudge).toHaveBeenCalledTimes(12);
    expect(r.fake.fx.nudge).toHaveBeenLastCalledWith(s.index, 412, 300);
    expect(r.fake.fx.catchAt).not.toHaveBeenCalled();
    expect(r.fake.fx.absorb).not.toHaveBeenCalled();
    expect(r.mash.textContent).toBe(COPY.call.turquoiseTap(RULES.kinds.turquoise.value));
    expect(r.taps.every((el) => (el.textContent ?? "") === "")).toBe(true);
    expect(r.wordTexts().filter((w) => w.startsWith("Turquoise"))).toEqual([]);
    expect(r.live.textContent).toBe("");
  });

  it("the count shows lightly by the star while it is in play, and goes when it is caught", () => {
    const s = firstOf(r, "turquoise");
    const t = s.spawnMs + 800;
    r.frame(t);
    expect(r.count.style.opacity === "" || r.count.style.opacity === "0").toBe(true);
    mashTo(r, s, t, 7);
    r.frame(t + 800);
    expect(r.count.textContent).toBe(`7/${HITS}`);
    expect(r.count.style.opacity).toBe("1");
    const drawn = r.bridge.drawn().stars.find((x) => x.id === s.index)!;
    expect(Math.abs(parseFloat(r.count.style.left) - drawn.x)).toBeLessThan(30);
    expect(parseFloat(r.count.style.top)).toBeGreaterThan(drawn.y);
    r.round.caught[s.index] = true;
    r.frame(t + 900);
    expect(r.count.style.opacity).toBe("0");
  });

  it("the last tap absorbs it, shows the star's whole stardust once, and says it once", () => {
    const s = firstOf(r, "turquoise");
    const t = s.spawnMs + 800;
    r.frame(t);
    r.live.textContent = "";
    mashTo(r, s, t, HITS - 1);
    expect(r.live.textContent).toBe("");
    r.round.hits[s.index] = HITS;
    r.next.tap = catchOf(s, t + HITS * 100, HITS, HITS);
    r.bridge.tap(500, 300, 0);
    expect(r.fake.fx.catchAt).toHaveBeenCalledTimes(1);
    expect(r.fake.fx.catchAt.mock.calls[0]![2]).toBe(3);
    expect(r.fake.fx.absorb).toHaveBeenCalledWith(s.index);
    expect(r.fake.fx.nudge).toHaveBeenCalledTimes(HITS - 1);
    const sum = HITS * RULES.kinds.turquoise.value;
    expect(r.wordTexts()).toContain(COPY.call.turquoise(sum));
    expect(r.live.textContent).toBe(COPY.live.turquoise(sum));
  });

  it("one that sets is said once, with its taps, and the sheep does not sulk", () => {
    const s = firstOf(r, "turquoise");
    r.frame(s.spawnMs + 800);
    mashTo(r, s, s.spawnMs + 800, 20);
    r.frame(s.endMs + 10, [escapeOf(s, s.endMs)]);
    expect(r.live.textContent).toBe(COPY.live.turquoiseAway(20));
    expect(r.fake.sheep.setState).not.toHaveBeenCalledWith("sulk");
    expect(r.wordTexts()).not.toContain(COPY.call.away);
    const untouched = r.round.stars.filter((x) => x.kind === "turquoise")[1]!;
    r.frame(untouched.endMs - 50);
    r.frame(untouched.endMs + 10, [escapeOf(untouched, untouched.endMs)]);
    expect(r.live.textContent).toBe(COPY.live.turquoiseAway(0));
  });

  it("the round's end hides the count and passes turquoise catches to the finish", () => {
    const s = firstOf(r, "turquoise");
    r.frame(s.spawnMs + 800);
    mashTo(r, s, s.spawnMs + 800, 3);
    r.frame(s.spawnMs + 900);
    expect(r.count.style.opacity).toBe("1");
    r.round.caughtBy.turquoise = 1;
    r.frame(60_000, [], [{ type: "end" }]);
    expect(r.count.style.opacity).toBe("0");
    expect(r.fake.fx.finish).toHaveBeenCalledWith(expect.objectContaining({ turquoise: 1 }));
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
