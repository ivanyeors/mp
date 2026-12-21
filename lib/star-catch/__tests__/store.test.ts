import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FieldId } from "../field";
import { starX, starY } from "../path";
import { replay, type Result, type SimEvent } from "../round";
import { RULES } from "../rules";
import { buildStars, type Star } from "../schedule";
import { PENDING_KEY, type StarCatchSnapshot } from "../store";
import { SIM_VERSION } from "../version";
import { fieldToView } from "../view";
import {
  boardOk,
  placed,
  Clock,
  done,
  flush,
  MemoryStorage,
  rectFor,
  rig,
  RUN_B,
  RUN_ID,
  serverFinish,
  started,
  toPlaying,
  type Rig,
} from "./store-rig";

const SEED = 20261220;

afterEach(() => {
  vi.restoreAllMocks();
});

function phase(r: Rig): string {
  const s = r.snap();
  return s.phase === "error" ? `error:${s.error}` : s.phase === "starting" ? `starting:${s.step}` : s.phase;
}

function playing(r: Rig) {
  const s = r.snap();
  if (s.phase !== "playing") throw new Error(`not playing: ${phase(r)}`);
  return s;
}

function liveAt(stars: Star[], caught: boolean[], t: number): Star[] {
  return stars.filter((s) => !caught[s.index] && s.spawnMs <= t && t < s.endMs);
}

function tapStar(r: Rig, field: FieldId, star: Star, t: number): SimEvent | null {
  const c = fieldToView(rectFor(field), starX(star, t - star.spawnMs), starY(star, t - star.spawnMs));
  return r.store.pointerDown(c.x, c.y, r.clock.t);
}

function emptyClient(field: FieldId, t: number, seed = SEED) {
  const stars = buildStars(RULES, seed, field);
  const w = field === "wide" ? 1600 : 900;
  const h = field === "wide" ? 800 : 1200;
  for (let y = 0; y <= h; y += 40) {
    for (let x = 0; x <= w; x += 40) {
      const clear = stars.every((s) => {
        if (!(s.spawnMs <= t && t < s.endMs)) return true;
        for (const lag of RULES.hitLagsMs) {
          const e = t - lag - s.spawnMs;
          if (e < 0) continue;
          const dx = starX(s, e) - x;
          const dy = starY(s, e) - y;
          const reach = s.radius * s.radius * (s.kind === "rainbow" ? 4 : 1);
          if (dx * dx + dy * dy <= reach) return false;
        }
        return true;
      });
      if (clear) return fieldToView(rectFor(field), x, y);
    }
  }
  throw new Error("no empty spot");
}

async function endRound(r: Rig): Promise<void> {
  await r.clock.advance(RULES.durationMs + 100);
}

describe("hidden and invited", () => {
  it("open goes to invited and reads the best once; a failed read leaves it null and asks again next time", async () => {
    const r = rig();
    r.store.open();
    expect(r.snap()).toEqual({ phase: "invited", best: null, played: false });
    expect(r.board.inputs).toEqual([{ range: "all" }]);
    await r.board.fail();
    expect(r.snap()).toEqual({ phase: "invited", best: null, played: false });
    r.store.dismiss();
    expect(phase(r)).toBe("hidden");
    r.store.open();
    expect(r.board.count).toBe(2);
    await r.board.reply(boardOk("all", 3840));
    expect(r.snap()).toEqual({ phase: "invited", best: 3840, played: false });
    r.store.dismiss();
    r.store.open();
    expect(r.board.count).toBe(2);
    expect(r.snap()).toEqual({ phase: "invited", best: 3840, played: false });
  });

  it("start goes from invited straight to the round, and close returns to hidden", async () => {
    const r = rig();
    r.store.open();
    r.store.dismiss();
    expect(phase(r)).toBe("hidden");
    r.store.open();
    r.store.start(rectFor("wide"));
    expect(r.snap()).toEqual({ phase: "starting", field: "wide", step: "request" });
    expect(r.start.inputs).toEqual([{ field: "wide", sim: SIM_VERSION, lang: "en" }]);
  });

  it("the field comes from the rect at start", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("tall"));
    expect(r.start.inputs[0].field).toBe("tall");
  });

  it("leaderboard from the card: loading, the board, a failed read with a retry, and close goes to hidden", async () => {
    const r = rig();
    r.store.open();
    await r.board.reply(boardOk("all", null));
    r.store.openBoard("week");
    expect(r.snap()).toMatchObject({ phase: "board", range: "week", board: "loading", back: null });
    await r.board.fail();
    expect(r.snap()).toMatchObject({ phase: "board", board: "failed" });
    r.store.retry();
    expect(r.snap()).toMatchObject({ phase: "board", board: "loading" });
    const reply = boardOk("week", 100);
    await r.board.reply(reply);
    expect(r.snap()).toMatchObject({ phase: "board", board: reply });
    r.store.closeBoard();
    expect(phase(r)).toBe("hidden");
  });

  it("switching tabs ignores the old tab's late answer", async () => {
    const r = rig();
    r.store.open();
    await r.board.reply(boardOk("all", null));
    r.store.openBoard("week");
    r.store.openBoard("all");
    await r.board.reply(boardOk("week"));
    expect(r.snap()).toMatchObject({ phase: "board", range: "all", board: "loading" });
    await r.board.reply(boardOk("all"));
    expect(r.snap()).toMatchObject({ phase: "board", range: "all", board: { range: "all" } });
  });

  it("a board read that never answers fails after 8 s instead of spinning", async () => {
    const r = rig();
    r.store.open();
    r.store.openBoard("week");
    await r.clock.advance(7999);
    expect(r.snap()).toMatchObject({ board: "loading" });
    await r.clock.advance(1);
    expect(r.snap()).toMatchObject({ board: "failed" });
  });
});

describe("starting", () => {
  it("started: countdown beats at 0, 500 and 1,000 ms, then playing at 1,500 ms with cues for the scene", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply(started(SEED));
    expect(r.snap()).toEqual({ phase: "starting", field: "wide", step: "countdown", beat: 0 });
    expect(r.store.frame()?.cues).toEqual([{ type: "beat", beat: 0 }]);
    await r.clock.advance(499);
    expect(r.snap()).toMatchObject({ step: "countdown", beat: 0 });
    await r.clock.advance(1);
    expect(r.snap()).toMatchObject({ step: "countdown", beat: 1 });
    await r.clock.advance(500);
    expect(r.snap()).toMatchObject({ step: "countdown", beat: 2 });
    const mid = r.store.frame();
    expect(mid?.cues).toEqual([
      { type: "beat", beat: 1 },
      { type: "beat", beat: 2 },
    ]);
    expect(mid?.t).toBe(-500);
    await r.clock.advance(499);
    expect(phase(r)).toBe("starting:countdown");
    await r.clock.advance(1);
    const s = playing(r);
    expect(s.hud).toMatchObject({ stardust: 0, combo: 0, mult: 1, secondsLeft: 60, leaveArmed: false });
    expect(s.hud.rainbows).toEqual(["pending", "pending", "pending", "pending"]);
    expect(r.store.frame()).toMatchObject({ t: 0, cues: [{ type: "go" }] });
  });

  it("a tap during the countdown is not a tap", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply(started(SEED));
    await r.clock.advance(1000);
    expect(r.store.pointerDown(400, 300, r.clock.t)).toBeNull();
    await r.clock.advance(500);
    expect(r.store.frame()?.round.taps).toBe(0);
  });

  it.each([
    ["busy", "error:rest"],
    ["stale", "error:stale"],
    ["off", "error:off"],
    ["rejected", "error:start"],
    ["unavailable", "error:start"],
  ] as const)("start answering %s goes to %s", async (state, expected) => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply({ state });
    expect(phase(r)).toBe(expected);
    expect(r.store.frame()).toBeNull();
  });

  it("a start that throws, rejects or never answers is error: start, and a late answer is ignored", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.fail();
    expect(phase(r)).toBe("error:start");

    const sync = rig();
    sync.start.throwNow = true;
    sync.store.open();
    expect(() => sync.store.start(rectFor("wide"))).not.toThrow();
    await flush();
    expect(phase(sync)).toBe("error:start");

    const slow = rig();
    slow.store.open();
    slow.store.start(rectFor("wide"));
    await slow.clock.advance(7999);
    expect(phase(slow)).toBe("starting:request");
    await slow.clock.advance(1);
    expect(phase(slow)).toBe("error:start");
    await slow.start.reply(started(SEED));
    expect(phase(slow)).toBe("error:start");
    expect(slow.store.frame()).toBeNull();
  });

  it("a started answer for another field or round length is stale", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply(started(SEED, "tall"));
    expect(phase(r)).toBe("error:stale");
    const q = rig();
    q.store.open();
    q.store.start(rectFor("wide"));
    await q.start.reply(started(SEED, "wide", { durationMs: 30000 } as never));
    expect(phase(q)).toBe("error:stale");
  });

  it("start failing once then succeeding", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply({ state: "unavailable" });
    expect(phase(r)).toBe("error:start");
    r.store.retry(rectFor("wide"));
    expect(phase(r)).toBe("starting:request");
    expect(r.start.count).toBe(2);
    await r.start.reply(started(SEED));
    await r.clock.advance(1500);
    expect(phase(r)).toBe("playing");
  });

  it("rest retries the start; stale reloads the page; off has nothing to retry", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply({ state: "busy" });
    r.store.retry(rectFor("wide"));
    expect(r.start.count).toBe(2);
    await r.start.reply({ state: "stale" });
    r.store.retry();
    expect(r.reloads).toBe(1);
    const off = rig();
    off.store.open();
    off.store.start(rectFor("wide"));
    await off.start.reply({ state: "off" });
    const before = off.snap();
    off.store.retry();
    expect(off.snap()).toBe(before);
    expect(off.start.count).toBe(1);
    off.store.dismiss();
    expect(phase(off)).toBe("hidden");
  });

  it("closing while the start is in flight goes to hidden and ignores the answer", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    r.store.dismiss();
    expect(phase(r)).toBe("hidden");
    await r.start.reply(started(SEED));
    expect(phase(r)).toBe("hidden");
    expect(r.store.frame()).toBeNull();
    await r.clock.advance(70000);
    expect(r.finish.count).toBe(0);
  });

  it("closing during the countdown drops the round", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply(started(SEED));
    r.store.dismiss();
    await r.clock.advance(70000);
    expect(phase(r)).toBe("hidden");
    expect(r.finish.count).toBe(0);
    expect(r.clock.pending()).toBe(0);
  });

  it("the start's best is shown in the HUD and passing it is marked", async () => {
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply(started(SEED, "wide", { best: 15 } as never));
    await r.clock.advance(1500);
    expect(playing(r).hud).toMatchObject({ best: 15, bestPassed: false });
    const f = r.store.frame();
    if (!f) throw new Error("no frame");
    let caught = 0;
    for (let t = 0; t < 20000 && caught < 2; t += 16) {
      await r.clock.advance(16);
      const fr = r.store.frame();
      if (!fr) break;
      const now = Math.floor(fr.t);
      const target = liveAt(fr.round.stars, fr.round.caught, now).find((s) => s.kind === "star");
      if (target && tapStar(r, "wide", target, now)?.type === "catch") caught += 1;
    }
    expect(playing(r).hud).toMatchObject({ best: 15, bestPassed: true });
  });
});

describe("playing", () => {
  it("the HUD snapshot is the same object across frames until a second ticks over", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    const first = r.snap();
    let notified = r.notified;
    for (let i = 0; i < 40; i += 1) {
      await r.clock.advance(5);
      r.store.frame();
    }
    expect(r.snap()).toBe(first);
    expect(r.notified).toBe(notified);
    await r.clock.advance(800);
    r.store.frame();
    expect(r.snap()).not.toBe(first);
    expect(playing(r).hud.secondsLeft).toBe(59);
    notified = r.notified;
    expect(r.store.getSnapshot()).toBe(r.store.getSnapshot());
    expect(r.notified).toBe(notified);
  });

  it("frame returns events since the last call, once each, and the fractional time", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(0.25);
    expect(r.store.frame()?.t).toBe(0.25);
    let all: SimEvent[] = [];
    for (let t = 0; t < 10000; t += 100) {
      await r.clock.advance(100);
      const f = r.store.frame();
      if (!f) throw new Error("no frame");
      all = all.concat(f.events);
    }
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((e) => e.type === "escape")).toBe(true);
    expect(new Set(all.map((e) => (e.type === "escape" ? e.star : -1))).size).toBe(all.length);
    expect(r.store.frame()?.events).toEqual([]);
  });

  it("taps are recorded only when the round accepts them: outside the field, lockout and too-old presses are dropped", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(2000);
    r.store.frame();
    expect(r.store.pointerDown(-5, 300, r.clock.t)).toBeNull();
    expect(r.store.pointerDown(400, 99, r.clock.t)).toBeNull();
    expect(r.store.pointerDown(801, 300, r.clock.t)).toBeNull();
    expect(r.store.pointerDown(Number.NaN, 300, r.clock.t)).toBeNull();
    const f0 = r.store.frame();
    expect(f0?.round.taps).toBe(0);
    expect(f0?.round.emptyTaps).toBe(0);

    const spot = emptyClient("wide", 2000);
    const ev = r.store.pointerDown(spot.x, spot.y, r.clock.t);
    expect(ev).toMatchObject({ type: "empty", t: 2000 });
    await r.clock.advance(100);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t)).toBeNull();
    await r.clock.advance(149);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t)).toBeNull();
    await r.clock.advance(1);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t)).toMatchObject({ type: "empty", t: 2250 });

    await r.clock.advance(500);
    r.store.frame();
    const now = r.clock.t;
    const stale = emptyClient("wide", 2750);
    expect(r.store.pointerDown(stale.x, stale.y, now - 41)).toBeNull();
    const f1 = r.store.frame();
    expect(f1?.round.taps).toBe(2);
  });

  it("a press dated inside the lockout is dropped even when the clamp would move it past the lockout", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(3000);
    r.store.frame();
    const spot = emptyClient("wide", 3000);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t)?.type).toBe("empty");
    await r.clock.advance(270);
    r.store.frame();
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t - 30)).toBeNull();
    expect(r.store.frame()?.round.taps).toBe(1);
  });

  it("a press is dated by its own timeStamp, not by when the store handles it", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(2000);
    r.store.frame();
    await r.clock.advance(100);
    const spot = emptyClient("wide", 2070);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t - 30)).toMatchObject({ type: "empty", t: 2070 });
    expect(r.store.frame()?.round.events.at(-1)).toMatchObject({ t: 2070 });
  });

  it("two fingers at once: the second tap is moved 20 ms later, not lost", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(4000);
    r.store.frame();
    const f = r.store.frame();
    if (!f) throw new Error("no frame");
    const live = liveAt(f.round.stars, f.round.caught, 4000).filter((s) => s.kind === "star");
    expect(live.length).toBeGreaterThanOrEqual(2);
    const a = tapStar(r, "wide", live[0], 4000);
    expect(a).toMatchObject({ type: "catch", t: 4000 });
    const c = fieldToView(rectFor("wide"), starX(live[1], 4020 - live[1].spawnMs), starY(live[1], 4020 - live[1].spawnMs));
    const b = r.store.pointerDown(c.x, c.y, r.clock.t);
    expect(b).toMatchObject({ t: 4020 });
  });

  it("a press 40 to 250 ms late counts only when it catches: on a star it is a catch at the round's time", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(4000);
    r.store.frame();
    await r.clock.advance(100);
    const f = r.store.frame();
    if (!f) throw new Error("no frame");
    const s = liveAt(f.round.stars, f.round.caught, 4100).find((x) => x.kind === "star");
    if (!s) throw new Error("no star");
    const c = fieldToView(rectFor("wide"), starX(s, 4100 - s.spawnMs), starY(s, 4100 - s.spawnMs));
    expect(r.store.pointerDown(c.x, c.y, r.clock.t - 100)).toMatchObject({ type: "catch", t: 4100, star: s.index });
    expect(r.store.frame()?.round.taps).toBe(1);
  });

  it("a press 100 ms late on empty sky is dropped with no combo step and no lockout", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(4000);
    r.store.frame();
    const f = r.store.frame();
    if (!f) throw new Error("no frame");
    const live = liveAt(f.round.stars, f.round.caught, 4000).filter((x) => x.kind === "star");
    expect(tapStar(r, "wide", live[0], 4000)).toMatchObject({ type: "catch", combo: 1 });
    await r.clock.advance(100);
    r.store.frame();
    const spot = emptyClient("wide", 4100);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t - 100)).toBeNull();
    const after = r.store.frame();
    expect(after?.round.taps).toBe(1);
    expect(after?.round.emptyTaps).toBe(0);
    expect(after?.round.combo).toBe(1);
    expect(after?.round.lockUntil).toBeLessThanOrEqual(4100);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t)).toMatchObject({ type: "empty", t: 4100 });
  });

  it("a press more than 250 ms late is dropped even on a star", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(4000);
    r.store.frame();
    await r.clock.advance(300);
    const f = r.store.frame();
    if (!f) throw new Error("no frame");
    const s = liveAt(f.round.stars, f.round.caught, 4300).find((x) => x.kind === "star");
    if (!s) throw new Error("no star");
    const c = fieldToView(rectFor("wide"), starX(s, 4300 - s.spawnMs), starY(s, 4300 - s.spawnMs));
    expect(r.store.pointerDown(c.x, c.y, r.clock.t - 300)).toBeNull();
    expect(r.store.frame()?.round.taps).toBe(0);
    expect(r.store.pointerDown(c.x, c.y, r.clock.t - 251)).toBeNull();
    expect(r.store.pointerDown(c.x, c.y, r.clock.t - 250)).toMatchObject({ type: "catch", t: 4300 });
  });

  it("a late press still keeps the lockout and the gap between taps", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(3000);
    r.store.frame();
    const spot = emptyClient("wide", 3000);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t)?.type).toBe("empty");
    await r.clock.advance(300);
    let f = r.store.frame();
    if (!f) throw new Error("no frame");
    const s = liveAt(f.round.stars, f.round.caught, 3300).find((x) => x.kind === "star");
    if (!s) throw new Error("no star");
    const c = fieldToView(rectFor("wide"), starX(s, 3300 - s.spawnMs), starY(s, 3300 - s.spawnMs));
    expect(r.store.pointerDown(c.x, c.y, r.clock.t - 100)).toBeNull();
    expect(r.store.frame()?.round.taps).toBe(1);

    await r.clock.advance(1700);
    r.store.frame();
    f = r.store.frame();
    if (!f) throw new Error("no frame");
    const live = liveAt(f.round.stars, f.round.caught, 5000).filter((x) => x.kind === "star");
    expect(live.length).toBeGreaterThanOrEqual(2);
    expect(tapStar(r, "wide", live[0], 5000)).toMatchObject({ type: "catch", t: 5000 });
    const at = 5000 + RULES.minTapGapMs;
    const d = fieldToView(rectFor("wide"), starX(live[1], at - live[1].spawnMs), starY(live[1], at - live[1].spawnMs));
    expect(r.store.pointerDown(d.x, d.y, r.clock.t - 60)).toMatchObject({ type: "catch", t: at, star: live[1].index });
  });

  it("an epoch timestamp (old Safari) is read as now, and a timestamp ahead of now never dates a tap in the future", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(5000);
    r.store.frame();
    const spot = emptyClient("wide", 5000);
    expect(r.store.pointerDown(spot.x, spot.y, 1_800_000_000_000)).toMatchObject({ t: 5000 });
    await r.clock.advance(1000);
    r.store.frame();
    const spot2 = emptyClient("wide", 6000);
    expect(r.store.pointerDown(spot2.x, spot2.y, r.clock.t + 300)).toMatchObject({ t: 6000 });
  });

  it("setRect re-fits the mapping for the same field and ignores another field mid-round", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(2000);
    r.store.frame();
    r.store.setRect(rectFor("tall"));
    const spot = emptyClient("wide", 2000);
    expect(r.store.pointerDown(spot.x, spot.y, r.clock.t)?.type).toBe("empty");
    const doubled = { ...rectFor("wide"), s: 1, ox: 0, oy: 0, width: 1600, height: 800 };
    r.store.setRect(doubled);
    await r.clock.advance(300);
    r.store.frame();
    expect(r.store.pointerDown(1500, 790, r.clock.t)).not.toBeNull();
    const last = r.store.frame()?.round;
    expect(last?.taps).toBe(2);
  });

  it("the last five seconds give one count cue each, and the end gives an end cue", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    const cues: unknown[] = [];
    for (let t = 0; t < 61000; t += 250) {
      await r.clock.advance(250);
      const f = r.store.frame();
      if (f) cues.push(...f.cues);
    }
    expect(cues).toEqual([
      { type: "beat", beat: 0 },
      { type: "beat", beat: 1 },
      { type: "beat", beat: 2 },
      { type: "go" },
      { type: "count", secondsLeft: 5 },
      { type: "count", secondsLeft: 4 },
      { type: "count", secondsLeft: 3 },
      { type: "count", secondsLeft: 2 },
      { type: "count", secondsLeft: 1 },
      { type: "end" },
    ]);
  });

  it("leave arms for 3,000 ms and disarms; nothing is sent", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    r.store.leave();
    expect(playing(r).hud.leaveArmed).toBe(true);
    await r.clock.advance(2999);
    expect(playing(r).hud.leaveArmed).toBe(true);
    await r.clock.advance(1);
    expect(playing(r).hud.leaveArmed).toBe(false);
    r.store.leave();
    expect(playing(r).hud.leaveArmed).toBe(true);
    expect(r.finish.count).toBe(0);
  });

  it("leave twice drops the round: hidden, nothing sent, nothing saved, no timer left", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(5000);
    r.store.leave();
    await r.clock.advance(1000);
    r.store.leave();
    expect(phase(r)).toBe("hidden");
    expect(r.store.frame()).toBeNull();
    await r.clock.advance(70000);
    expect(r.finish.count).toBe(0);
    expect(r.storage.getItem(PENDING_KEY)).toBeNull();
    expect(r.clock.pending()).toBe(0);
  });

  it("closing is ignored mid-round and while finishing", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    const s = r.snap();
    r.store.dismiss();
    expect(r.snap()).toBe(s);
    await endRound(r);
    expect(phase(r)).toBe("finishing");
    r.store.dismiss();
    expect(phase(r)).toBe("finishing");
  });

  it("a hidden tab (no frame calls) still ends the round at 60 s and sends exactly { runId, taps }", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(1000);
    r.store.frame();
    const spot = emptyClient("wide", 1000);
    r.store.pointerDown(spot.x, spot.y, r.clock.t);
    await r.clock.advance(RULES.durationMs - 1000 - 1);
    expect(r.finish.count).toBe(0);
    expect(phase(r)).toBe("playing");
    await r.clock.advance(1);
    expect(phase(r)).toBe("finishing");
    expect(r.finish.count).toBe(1);
    const payload = r.finish.inputs[0];
    expect(Object.keys(payload).sort()).toEqual(["runId", "taps"]);
    expect(payload.runId).toBe(RUN_ID);
    expect(payload.taps).toHaveLength(3);
    expect(payload.taps[0]).toBe(1000);
    const pending = JSON.parse(r.storage.getItem(PENDING_KEY) ?? "null");
    expect(Object.keys(pending).sort()).toEqual(["endedAt", "field", "runId", "seed", "taps", "v"]);
    expect(pending).toMatchObject({ v: SIM_VERSION, runId: RUN_ID, seed: SEED, field: "wide", taps: payload.taps });
    const f = r.store.frame();
    expect(f?.t).toBe(RULES.durationMs);
    expect(f?.cues).toEqual([{ type: "end" }]);
  });

  it("taps after 60 s are not taps", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    await r.clock.advance(RULES.durationMs);
    expect(phase(r)).toBe("finishing");
    expect(r.store.pointerDown(400, 300, r.clock.t)).toBeNull();
    expect(r.finish.inputs[0].taps).toEqual([]);
  });

  it("with no frames for 5 s the HUD clock still moves each second, and the next frame has every event of those 5 s once", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    r.store.frame();
    const seconds: number[] = [];
    r.store.subscribe(() => {
      const s = r.snap();
      if (s.phase === "playing" && s.hud.secondsLeft !== seconds.at(-1)) seconds.push(s.hud.secondsLeft);
    });
    await r.clock.advance(5000);
    expect(seconds).toEqual([59, 58, 57, 56, 55]);
    const expected = buildStars(RULES, SEED, "wide")
      .filter((s) => s.endMs <= 5000)
      .sort((a, b) => a.endMs - b.endMs || a.index - b.index)
      .map((s) => s.index);
    expect(expected.length).toBeGreaterThan(0);
    const f = r.store.frame();
    expect(f?.events.map((e) => (e.type === "escape" ? e.star : -1))).toEqual(expected);
    expect(r.store.frame()?.events).toEqual([]);
  });

  it("with no frames the rainbow pips still turn to away", async () => {
    const r = rig();
    await toPlaying(r, SEED);
    const first = buildStars(RULES, SEED, "wide").find((s) => s.kind === "rainbow");
    if (!first) throw new Error("no rainbow");
    await r.clock.advance(first.endMs + 1000);
    expect(playing(r).hud.rainbows[0]).toBe("away");
  });

  describe("the field is fixed from start until the round is over", () => {
    async function check(r: Rig, refuseAt: "request" | "countdown" | "playing") {
      r.store.open();
      r.store.start(rectFor("wide"));
      if (refuseAt === "request") r.store.setRect(rectFor("tall"));
      await r.start.reply(started(SEED));
      if (refuseAt === "countdown") r.store.setRect(rectFor("tall"));
      await r.clock.advance(1500);
      if (refuseAt === "playing") r.store.setRect(rectFor("tall"));
      await r.clock.advance(2000);
      r.store.frame();
      const spot = emptyClient("wide", 2000);
      const units = { x: Math.round(spot.x / 0.5), y: Math.round((spot.y - 100) / 0.5) };
      expect(r.store.pointerDown(spot.x, spot.y, r.clock.t)).toMatchObject({ type: "empty" });
      await endRound(r);
      expect(r.finish.inputs[0].taps).toEqual([2000, units.x, units.y]);
    }
    it.each(["request", "countdown", "playing"] as const)("a tall rect during %s is refused", async (at) => {
      await check(rig(), at);
    });
  });

});

describe("finishing", () => {
  async function toFinishing(r: Rig) {
    await toPlaying(r, SEED);
    await endRound(r);
    expect(phase(r)).toBe("finishing");
  }

  it("done goes to result with the server's reply whole, and clears the pending save", async () => {
    const r = rig();
    await toFinishing(r);
    const s = r.snap();
    if (s.phase !== "finishing") throw new Error("not finishing");
    const reply = done(s.local);
    await r.finish.reply(reply);
    expect(r.snap()).toEqual({ phase: "result", placed: reply, from: "round", local: s.local });
    expect(r.snap().phase === "result" && r.snap()).toMatchObject({ placed: reply });
    expect((r.snap() as Extract<StarCatchSnapshot, { phase: "result" }>).placed).toBe(reply);
    expect(r.storage.getItem(PENDING_KEY)).toBeNull();
  });

  it("done with needsName goes to the name step", async () => {
    const r = rig();
    await toFinishing(r);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>;
    await r.finish.reply(done(s.local, { needsName: true, shownAs: null, onBoard: false }));
    expect(r.snap()).toMatchObject({ phase: "name", saving: false, failed: null, from: "round" });
  });

  it.each([
    ["rejected", "error:refused"],
    ["expired", "error:save-gone"],
    ["stale", "error:stale"],
  ] as const)("finish answering %s goes to %s and clears the pending save", async (state, expected) => {
    const r = rig();
    await toFinishing(r);
    await r.finish.reply({ state });
    expect(phase(r)).toBe(expected);
    expect(r.storage.getItem(PENDING_KEY)).toBeNull();
    await r.clock.advance(120000);
    expect(r.finish.count).toBe(1);
  });

  it("a verdict that differs from the local total is logged once and the server's is shown", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = rig();
    await toFinishing(r);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>;
    const server = { ...s.local, score: s.local.score + 10 };
    await r.finish.reply(done(server));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("[star-catch] verdict mismatch");
    expect(r.snap()).toMatchObject({ phase: "result", placed: { result: { score: s.local.score + 10 } } });
  });

  it("no mismatch is logged when the totals agree", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = rig();
    await toFinishing(r);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>;
    await r.finish.reply(done(s.local));
    expect(warn).not.toHaveBeenCalled();
  });

  it("finish failing is retried 1, 2, 4 and 8 s apart, then every 8 s, then error: save at 55 s", async () => {
    const r = rig();
    await toFinishing(r);
    const ended = r.finish.calls[0].at;
    const failedAt = r.clock.t;
    const gaps: number[] = [];
    await r.finish.fail();
    expect(r.snap()).toMatchObject({ phase: "finishing", retrying: true });
    for (let i = 0; i < 4; i += 1) {
      const before = r.finish.count;
      const from = r.clock.t;
      while (r.finish.count === before) await r.clock.advance(250);
      gaps.push(r.clock.t - from);
      await r.finish.reply({ state: "unavailable" });
    }
    expect(gaps).toEqual([1000, 2000, 4000, 8000]);
    const times: number[] = [];
    while (phase(r) === "finishing") {
      await r.clock.advance(250);
      if (r.finish.calls.length > 0) {
        times.push(r.finish.calls[0].at - failedAt);
        await r.finish.fail();
      }
    }
    expect(times).toEqual([23000, 31000, 39000, 47000]);
    expect(phase(r)).toBe("error:save");
    expect(r.clock.t - ended).toBeLessThanOrEqual(55000 + 250);
    expect(r.clock.t - ended).toBeGreaterThanOrEqual(55000);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "error" }>;
    expect(s.local).not.toBeNull();
    await r.clock.advance(120000);
    expect(r.finish.count).toBe(9);
  });

  it("an online event cuts the wait short", async () => {
    const r = rig();
    await toFinishing(r);
    await r.finish.fail();
    await r.clock.advance(500);
    expect(r.finish.count).toBe(1);
    await r.online();
    expect(r.finish.count).toBe(2);
    await r.online();
    expect(r.finish.count).toBe(2);
    await r.finish.fail();
    await r.clock.advance(1999);
    expect(r.finish.count).toBe(2);
    await r.clock.advance(1);
    expect(r.finish.count).toBe(3);
  });

  it("a finish that never answers times out after 12 s and is retried by itself; a late done from it is still accepted", async () => {
    const r = rig();
    await toFinishing(r);
    const sentAt = r.finish.calls[0].at;
    await r.clock.advance(sentAt + 12000 - r.clock.t - 1);
    expect(r.finish.count).toBe(1);
    await r.clock.advance(1);
    expect(r.snap()).toMatchObject({ phase: "finishing", retrying: true });
    await r.clock.advance(1000);
    expect(r.finish.count).toBe(2);
    const local = (r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>).local;
    await r.finish.answer((_, i) => i === 0, { state: "rejected" });
    expect(phase(r)).toBe("finishing");
    expect(r.storage.getItem(PENDING_KEY)).not.toBeNull();
    await r.finish.answer((_, i) => i === 0, done(local));
    expect(phase(r)).toBe("result");
    expect(r.storage.getItem(PENDING_KEY)).toBeNull();
  });

  it("a hung call past the window becomes error: save, and its late done is accepted", async () => {
    const r = rig();
    await toFinishing(r);
    await r.clock.advance(55000);
    expect(phase(r)).toBe("error:save");
    expect(r.finish.count).toBeGreaterThan(1);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "error" }>;
    await r.finish.reply(done(s.local as never));
    expect(phase(r)).toBe("result");
  });

  it("try again after error: save always sends a new call, even when every call hangs, until expired", async () => {
    const r = rig();
    await toFinishing(r);
    await r.clock.advance(70000);
    expect(phase(r)).toBe("error:save");
    const count = r.finish.count;
    r.store.retry();
    expect(r.snap()).toMatchObject({ phase: "finishing", retrying: true });
    expect(r.finish.count).toBe(count + 1);
    await r.finish.replyLast({ state: "unavailable" });
    expect(phase(r)).toBe("error:save");
    r.store.retry();
    expect(r.finish.count).toBe(count + 2);
    await r.clock.advance(11999);
    expect(phase(r)).toBe("finishing");
    await r.clock.advance(1);
    expect(phase(r)).toBe("error:save");
    r.store.retry();
    expect(r.finish.count).toBe(count + 3);
    await r.finish.replyLast({ state: "expired" });
    expect(phase(r)).toBe("error:save-gone");
    r.store.retry();
    expect(phase(r)).toBe("error:save-gone");
  });

  it("a call that times out late in the window is followed by one last attempt", async () => {
    const r = rig();
    await toFinishing(r);
    const ended = r.finish.calls[0].at;
    let hung = false;
    while (!hung) {
      await r.clock.advance(250);
      const c = r.finish.calls[0];
      if (!c) continue;
      if (c.at - ended >= 39000) hung = true;
      else await r.finish.fail();
    }
    const hungAt = r.finish.calls[0].at;
    const count = r.finish.count;
    await r.clock.advance(hungAt + 12000 - r.clock.t);
    expect(r.finish.count).toBe(count + 1);
    expect(r.finish.calls.at(-1)?.at).toBe(hungAt + 12000);
    expect(phase(r)).toBe("finishing");
  });

  it("online in the last seconds of the window, and in error: save, sends at once", async () => {
    const r = rig();
    await toFinishing(r);
    const ended = r.finish.calls[0].at;
    while (r.clock.t - ended < 50000) {
      await r.clock.advance(250);
      while (r.finish.calls.length > 0) await r.finish.fail();
    }
    expect(phase(r)).toBe("finishing");
    const count = r.finish.count;
    await r.online();
    expect(r.finish.count).toBe(count + 1);
    await r.finish.fail();
    await r.clock.advance(6000);
    expect(phase(r)).toBe("error:save");
    await r.online();
    expect(r.finish.count).toBe(count + 2);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "error" }>;
    await r.finish.reply(done(s.local as never));
    expect(phase(r)).toBe("result");
  });

  it("closing after error: save keeps the pending save for a reload; a late done still clears it", async () => {
    const r = rig();
    await toFinishing(r);
    await r.clock.advance(55000);
    r.store.dismiss();
    expect(phase(r)).toBe("hidden");
    expect(r.storage.getItem(PENDING_KEY)).not.toBeNull();
    await r.finish.replyLast({ state: "rejected" });
    expect(r.storage.getItem(PENDING_KEY)).not.toBeNull();
    const local = replay(RULES, SEED, "wide", [])?.result as Result;
    await r.finish.replyLast(done(local));
    expect(phase(r)).toBe("hidden");
    expect(r.storage.getItem(PENDING_KEY)).toBeNull();
  });

  it("a late answer from run A during run B is ignored and leaves B's pending save alone", async () => {
    const r = rig();
    await toFinishing(r);
    await r.clock.advance(56000);
    r.store.dismiss();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply(started(SEED + 1, "wide", { runId: RUN_B } as never));
    await r.clock.advance(1500 + RULES.durationMs + 100);
    expect(phase(r)).toBe("finishing");
    const pendingB = r.storage.getItem(PENDING_KEY);
    expect(JSON.parse(pendingB ?? "null")).toMatchObject({ runId: RUN_B });
    const a = (r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>).local;
    await r.finish.answer((input) => input.runId === RUN_ID, done(a));
    await r.finish.answer((input) => input.runId === RUN_ID, { state: "rejected" });
    while (r.finish.calls.some((c) => c.input.runId === RUN_ID)) {
      await r.finish.answer((input) => input.runId === RUN_ID, { state: "expired" });
    }
    expect(phase(r)).toBe("finishing");
    expect(r.storage.getItem(PENDING_KEY)).toBe(pendingB);
    await r.finish.answer((input) => input.runId === RUN_B, done(a));
    expect(phase(r)).toBe("result");
    expect(r.storage.getItem(PENDING_KEY)).toBeNull();
  });

  it.each([
    ["no result", (l: Result) => ({ ...done(l), result: undefined })],
    ["a result missing its counts", (l: Result) => ({ ...done(l), result: { score: l.score } })],
    ["a malformed best", (l: Result) => ({ ...done(l), best: null })],
    ["a week without best", (l: Result) => ({ ...done(l), week: { rank: 1, above: null } })],
    ["an unknown state", () => ({ state: "maintenance" })],
    ["no body", () => null],
  ])("a finish reply with %s counts as a failed attempt: pending kept, retried, logged", async (_, make) => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = rig();
    await toFinishing(r);
    const local = (r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>).local;
    await r.finish.reply(make(local) as never);
    expect(err).toHaveBeenCalledWith("[star-catch] malformed reply");
    expect(err).toHaveBeenCalledTimes(1);
    expect(r.snap()).toMatchObject({ phase: "finishing", retrying: true });
    expect(r.storage.getItem(PENDING_KEY)).not.toBeNull();
    await r.clock.advance(1000);
    expect(r.finish.count).toBe(2);
    await r.finish.reply(done(local));
    expect(phase(r)).toBe("result");
  });

  it("a store created with a pending save younger than 55 s resumes it", async () => {
    const first = rig();
    await toFinishing(first);
    const taps = first.finish.inputs[0].taps;
    const clock = new Clock();
    clock.t = first.finish.calls[0].at + 20000;
    const storage = first.storage;
    const second = rig({ storage, clock });
    expect(phase(second)).toBe("finishing");
    expect(second.finish.inputs).toEqual([{ runId: RUN_ID, taps }]);
    expect(second.store.frame()).toBeNull();
    await second.finish.fail();
    await second.clock.advance(34999);
    while (second.finish.calls.length > 0) await second.finish.fail();
    expect(phase(second)).toBe("finishing");
    await second.clock.advance(1);
    expect(phase(second)).toBe("error:save");
    second.store.retry();
    const local = (first.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>).local;
    await second.finish.reply(done(local));
    expect(phase(second)).toBe("result");
    expect(storage.getItem(PENDING_KEY)).toBeNull();
  });

  describe("a pending save is rebuilt from its own taps and checked field by field", () => {
    const TAPS = [1000, 10, 10];
    function entry(clock: Clock, change: Record<string, unknown> = {}) {
      return { v: SIM_VERSION, runId: RUN_ID, seed: SEED, field: "wide", taps: TAPS, endedAt: clock.epoch() - 1000, ...change };
    }
    function load(change: Record<string, unknown> | string, clock = new Clock()) {
      const storage = new MemoryStorage();
      storage.setItem(PENDING_KEY, typeof change === "string" ? change : JSON.stringify(entry(clock, change)));
      return { r: rig({ storage, clock }), storage };
    }

    it("a good entry resumes", () => {
      const { r } = load({});
      expect(phase(r)).toBe("finishing");
      expect(r.finish.inputs).toEqual([{ runId: RUN_ID, taps: TAPS }]);
    });

    it("an entry a little in the future (clock skew) resumes", () => {
      const clock = new Clock();
      const { r } = load({ endedAt: clock.epoch() + 4000 }, clock);
      expect(phase(r)).toBe("finishing");
    });

    it.each([
      ["another sim version", { v: SIM_VERSION + 1 }],
      ["no version", { v: undefined }],
      ["a run id that is not a uuid", { runId: "run-1" }],
      ["a numeric run id", { runId: 5 }],
      ["a negative seed", { seed: -1 }],
      ["a seed past uint32", { seed: 2 ** 32 }],
      ["a fractional seed", { seed: 1.5 }],
      ["a string seed", { seed: "1" }],
      ["an unknown field", { field: "square" }],
      ["taps not in threes", { taps: [1000, 10, 10, 1200] }],
      ["a fractional tap", { taps: [1000, 10, 10.5] }],
      ["a string tap", { taps: ["1000", 10, 10] }],
      ["an unsafe integer tap", { taps: [1000, 10, 2 ** 60] }],
      ["taps the round refuses", { taps: [2000, 10, 10, 1000, 10, 10] }],
      ["a tap outside the field", { taps: [1000, 10, 900] }],
      ["taps that are not a list", { taps: "1000,10,10" }],
      ["an end in the future", { endedAt: 10_000_000_000_000 }],
      ["an end that is not a number", { endedAt: "now" }],
      ["an end 55 s ago", { endedAt: 1_800_000_000_000 + 10_000 - 55000 }],
    ])("an entry with %s is dropped", (_, change) => {
      const { r, storage } = load(change as Record<string, unknown>);
      expect(phase(r)).toBe("hidden");
      expect(r.finish.count).toBe(0);
      expect(storage.getItem(PENDING_KEY)).toBeNull();
    });

    it("unreadable JSON is dropped", () => {
      const { r, storage } = load("{not json");
      expect(phase(r)).toBe("hidden");
      expect(storage.getItem(PENDING_KEY)).toBeNull();
    });

    it("a stored total is never shown: the counting screen shows the entry's own replay", () => {
      const caught = buildStars(RULES, SEED, "wide").find((s) => s.kind === "star");
      if (!caught) throw new Error("no star");
      const e = 600;
      const taps = [caught.spawnMs + e, starX(caught, e), starY(caught, e)];
      const own = replay(RULES, SEED, "wide", taps)?.result;
      const { r } = load({ taps, local: { score: 999999 }, score: 999999 });
      const s = r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>;
      expect(s.phase).toBe("finishing");
      expect(s.local).toEqual(own);
      expect(s.local.score).not.toBe(999999);
      expect(s.local.caught.star).toBe(own?.caught.star);
    });
  });

  it("a store with no storage at all, or one that throws, still plays and saves", async () => {
    const throwing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    const r = rig({ storage: throwing as unknown as MemoryStorage });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await toPlaying(r, SEED);
    await endRound(r);
    expect(phase(r)).toBe("finishing");
    expect(r.finish.count).toBe(1);
  });
});

describe("after a round", () => {
  async function toResult(r: Rig, extra = {}) {
    await toPlaying(r, SEED);
    await endRound(r);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>;
    await r.finish.reply(done(s.local, extra));
  }

  it("result: leaderboard opens with back, back returns to the same result, close goes to hidden", async () => {
    const r = rig();
    await toResult(r);
    const result = r.snap();
    r.store.openBoard("week");
    expect(r.snap()).toMatchObject({ phase: "board", range: "week", back: "result", board: "loading" });
    r.store.openBoard("all");
    expect(r.snap()).toMatchObject({ phase: "board", range: "all", back: "result" });
    r.store.closeBoard();
    expect(r.snap()).toBe(result);
    r.store.dismiss();
    expect(phase(r)).toBe("hidden");
  });

  it("play again from the result and from the board goes straight to starting with a fresh rect", async () => {
    const r = rig();
    await toResult(r);
    r.store.playAgain(rectFor("wide"));
    expect(r.snap()).toEqual({ phase: "starting", field: "wide", step: "request" });
    expect(r.start.count).toBe(2);
    await r.start.reply(started(SEED + 1));
    await r.clock.advance(1500);
    expect(phase(r)).toBe("playing");
    await endRound(r);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>;
    await r.finish.reply(done(s.local));
    r.store.openBoard("week");
    r.store.playAgain(rectFor("tall"));
    expect(r.snap()).toEqual({ phase: "starting", field: "tall", step: "request" });
  });

  it("play again with no rect ever given goes to the card: after a resumed save, and from the card's leaderboard", async () => {
    const clock = new Clock();
    const storage = new MemoryStorage();
    storage.setItem(
      PENDING_KEY,
      JSON.stringify({ v: SIM_VERSION, runId: RUN_ID, seed: SEED, field: "wide", taps: [], endedAt: clock.epoch() - 1000 }),
    );
    const r = rig({ storage, clock });
    await r.finish.reply(done(replay(RULES, SEED, "wide", [])?.result as Result, { best: { before: 700, isNew: false } }));
    expect(phase(r)).toBe("result");
    r.store.playAgain();
    expect(r.snap()).toEqual({ phase: "invited", best: 700, played: true });
    r.store.start(rectFor("wide"));
    expect(phase(r)).toBe("starting:request");

    const q = rig();
    q.store.open();
    q.store.openBoard("week");
    q.store.playAgain();
    expect(phase(q)).toBe("invited");
  });

  it("play again after a refused or expired run", async () => {
    for (const state of ["rejected", "expired"] as const) {
      const r = rig();
      await toPlaying(r, SEED);
      await endRound(r);
      await r.finish.reply({ state });
      r.store.playAgain(rectFor("tall"));
      expect(phase(r)).toBe("starting:request");
    }
  });

  it("Try again after a failed or held start never reuses the old rect: with none given it goes to the card; with one it starts on that one", async () => {
    for (const state of ["unavailable", "busy"] as const) {
      const r = rig();
      r.store.open();
      r.store.start(rectFor("tall"));
      await r.start.reply({ state });
      expect(phase(r)).toBe(state === "busy" ? "error:rest" : "error:start");
      r.store.retry();
      expect(r.snap()).toMatchObject({ phase: "invited" });
      expect(r.start.count).toBe(1);
      r.store.start(rectFor("wide"));
      await r.start.reply({ state });
      r.store.retry(rectFor("wide"));
      expect(phase(r)).toBe("starting:request");
      expect(r.start.calls.at(-1)?.input).toMatchObject({ field: "wide" });
    }
  });

  it("play again with no fitting rect never reuses the last round's rect: it goes to the card and starts nothing", async () => {
    const r = rig();
    await toResult(r, { best: { before: 700, isNew: false } });
    const starts = r.start.count;
    r.store.playAgain();
    expect(r.snap()).toMatchObject({ phase: "invited" });
    expect(r.start.count).toBe(starts);
    r.store.playAgain(undefined);
    expect(r.start.count).toBe(starts);
  });

  it("the best known after a round is offered on the next card", async () => {
    const r = rig();
    await toResult(r, { best: { before: 5000, isNew: false } });
    r.store.dismiss();
    r.store.open();
    expect(r.snap()).toEqual({ phase: "invited", best: 5000, played: true });
  });

  it("a round that ends marks the visit as played, even with no stardust and no best; a failed start or leaving mid-round does not", async () => {
    const r = rig();
    r.store.open();
    expect(r.snap()).toEqual({ phase: "invited", best: null, played: false });
    r.store.start(rectFor("wide"));
    await r.start.reply({ state: "unavailable" });
    r.store.dismiss();
    r.store.open();
    expect(r.snap()).toEqual({ phase: "invited", best: null, played: false });
    r.store.dismiss();
    await toPlaying(r, SEED);
    r.store.leave();
    r.store.leave();
    expect(phase(r)).toBe("hidden");
    r.store.open();
    expect(r.snap()).toEqual({ phase: "invited", best: null, played: false });
    r.store.dismiss();
    await toPlaying(r, SEED);
    await endRound(r);
    expect(phase(r)).toBe("finishing");
    await r.finish.reply({ state: "rejected" });
    expect(phase(r)).toBe("error:refused");
    r.store.dismiss();
    r.store.open();
    expect(r.snap()).toEqual({ phase: "invited", best: null, played: true });
    const fresh = rig();
    fresh.store.open();
    expect(fresh.snap()).toEqual({ phase: "invited", best: null, played: false });
  });

  it("name: without the action the save fails softly; Not now goes to result off the board; Add your name comes back", async () => {
    const r = rig();
    await toResult(r, { needsName: true, shownAs: null, onBoard: false });
    r.store.saveName("Ivan", "Yeo");
    expect(r.snap()).toMatchObject({ phase: "name", failed: "failed", saving: false });
    r.store.skipName();
    expect(r.snap()).toMatchObject({ phase: "result", placed: { onBoard: false, needsName: true } });
    r.store.editName();
    expect(r.snap()).toMatchObject({ phase: "name", failed: null });
  });

  it("name: saved goes to result on the board with the new name; invalid and failures stay with a reason", async () => {
    const r = rig({ withName: true });
    await toResult(r, { needsName: true, shownAs: null, onBoard: false, week: null });
    r.store.saveName("I", "");
    expect(r.snap()).toMatchObject({ phase: "name", saving: true });
    r.store.saveName("again", "");
    expect(r.name.count).toBe(1);
    await r.name.reply({ state: "invalid" });
    expect(r.snap()).toMatchObject({ phase: "name", saving: false, failed: "invalid" });
    r.store.saveName("Ivan", "Yeo");
    await r.name.reply({ state: "unavailable" });
    expect(r.snap()).toMatchObject({ phase: "name", failed: "failed" });
    r.store.saveName("Ivan", "Yeo");
    await r.clock.advance(8000);
    expect(r.snap()).toMatchObject({ phase: "name", saving: false, failed: "failed" });
    r.store.saveName("Ivan", "Yeo");
    const week = { rank: 4, best: 8800, above: { name: "Mei T.", score: 9000 } };
    await r.name.reply({ state: "saved", shownAs: "Late answer", week: null, onBoard: true });
    expect(r.snap()).toMatchObject({ phase: "name", saving: true });
    await r.name.reply({ state: "saved", shownAs: "Ivan Y.", week, onBoard: true });
    expect(r.name.inputs.at(-1)).toEqual({ first: "Ivan", last: "Yeo" });
    expect(r.snap()).toMatchObject({
      phase: "result",
      placed: { shownAs: "Ivan Y.", week, onBoard: true, needsName: false },
    });
    r.store.editName();
    expect(phase(r)).toBe("result");
  });

  it("name: a saved name for a hidden Customer stays off the board, as the reply says", async () => {
    const r = rig({ withName: true });
    await toResult(r, { needsName: true, shownAs: null, onBoard: false, week: null });
    r.store.saveName("Ivan", "Yeo");
    await r.name.reply({ state: "saved", shownAs: "Ivan Y.", week: null, onBoard: false });
    expect(r.snap()).toMatchObject({ phase: "result", placed: { shownAs: "Ivan Y.", week: null, onBoard: false, needsName: false } });
  });

  it("name and hide: not_customer is a failed save, never a crash", async () => {
    const r = rig({ withName: true, withHide: true });
    await toResult(r, { needsName: true, shownAs: null, onBoard: false });
    r.store.saveName("Ivan", "Yeo");
    await r.name.reply({ state: "not_customer" });
    expect(r.snap()).toMatchObject({ phase: "name", saving: false, failed: "failed" });
    const q = rig({ withHide: true });
    q.store.open();
    await q.board.reply(boardOk("all"));
    q.store.openBoard("week");
    await q.board.reply(boardOk("week"));
    for (const reply of [{ state: "not_customer" }, { state: "rejected" }] as const) {
      q.store.setHidden(true);
      await q.hide.reply(reply);
      expect(q.snap()).toMatchObject({ phase: "board", hiding: "failed" });
    }
  });

  it("hide: saved re-reads the board; a failure is shown; absent action fails softly", async () => {
    const r = rig({ withHide: true });
    r.store.open();
    await r.board.reply(boardOk("all"));
    r.store.openBoard("week");
    await r.board.reply(boardOk("week"));
    r.store.setHidden(true);
    expect(r.snap()).toMatchObject({ phase: "board", hiding: "saving" });
    await r.hide.reply({ state: "unavailable" });
    expect(r.snap()).toMatchObject({ phase: "board", hiding: "failed" });
    r.store.setHidden(true);
    await r.hide.reply({ state: "saved", hidden: true });
    expect(r.hide.inputs).toEqual([{ hidden: true }, { hidden: true }]);
    expect(r.snap()).toMatchObject({ phase: "board", board: "loading", hiding: "idle", range: "week" });
    expect(r.board.count).toBe(3);

    const q = rig();
    q.store.open();
    q.store.openBoard("week");
    await q.board.reply(boardOk("all"));
    await q.board.reply(boardOk("week"));
    q.store.setHidden(true);
    expect(q.snap()).toMatchObject({ hiding: "failed" });
  });
});

describe("malformed and unknown replies go to that call's failure state", () => {
  const result = () => replay(RULES, SEED, "wide", []) ?.result as Result;

  it.each([
    ["claimed without a result", () => ({ state: "claimed", moved: 1, ...placed(result()), result: { score: 1 } })],
    ["claimed without moved", () => ({ state: "claimed", ...placed(result()) })],
    ["claimed with a bad week", () => ({ state: "claimed", moved: 1, ...placed(result()), week: { rank: "1" } })],
    ["claimed without notCustomer", () => ({ state: "claimed", moved: 1, ...placed(result()), notCustomer: undefined })],
    ["an unknown state", () => ({ state: "maybe" })],
    ["no body", () => undefined],
  ])("claim: %s is error: claim", async (_, make) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = rig();
    r.store.claim();
    await r.claim.reply(make() as never);
    expect(phase(r)).toBe("error:claim");
  });

  it.each([
    ["rows that are not a list", () => ({ ...boardOk("week"), rows: "none" })],
    ["a row without a name", () => ({ ...boardOk("week"), rows: [{ rank: 1, score: 3, you: false }] })],
    ["no resetsAt", () => ({ ...boardOk("week"), resetsAt: undefined })],
    ["a string best", () => ({ ...boardOk("week"), best: "10" })],
    ["no viewer", () => ({ ...boardOk("week"), viewer: undefined })],
    ["an unknown viewer", () => ({ ...boardOk("week"), viewer: { kind: "admin" } })],
    ["a customer viewer without hidden", () => ({ ...boardOk("week"), viewer: { kind: "customer", shownAs: null } })],
    ["an unknown state", () => ({ state: "maybe" })],
    ["no body", () => null],
  ])("board: %s is a failed board, and the card's best is left alone", async (_, make) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = rig();
    r.store.open();
    await r.board.reply({ ...(make() as object), range: "all" } as never);
    expect(r.snap()).toEqual({ phase: "invited", best: null, played: false });
    r.store.openBoard("week");
    await r.board.reply(make() as never);
    expect(r.snap()).toMatchObject({ phase: "board", board: "failed" });
  });

  it.each([
    ["a numeric shownAs", { state: "saved", shownAs: 5, week: null, onBoard: true }],
    ["a malformed week", { state: "saved", shownAs: "Ivan Y.", week: { rank: 1 }, onBoard: true }],
    ["no onBoard", { state: "saved", shownAs: "Ivan Y.", week: null }],
    ["an unknown state", { state: "maybe" }],
  ])("name: %s is a failed save", async (_, reply) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = rig({ withName: true });
    await toPlaying(r, SEED);
    await endRound(r);
    await r.finish.reply(done(result(), { needsName: true, shownAs: null, onBoard: false }));
    r.store.saveName("Ivan", "Yeo");
    await r.name.reply(reply as never);
    expect(r.snap()).toMatchObject({ phase: "name", saving: false, failed: "failed" });
  });

  it.each([
    ["no hidden flag", { state: "saved" }],
    ["an unknown state", { state: "maybe" }],
  ])("hide: %s is a failed hide", async (_, reply) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = rig({ withHide: true });
    r.store.open();
    r.store.openBoard("week");
    await r.board.reply(boardOk("all"));
    await r.board.reply(boardOk("week"));
    r.store.setHidden(true);
    await r.hide.reply(reply as never);
    expect(r.snap()).toMatchObject({ phase: "board", hiding: "failed" });
  });

  it("start: a started reply with a bad seed or best is error: start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const extra of [{ seed: -1 }, { seed: 1.5 }, { best: "10" }, { runId: 7 }]) {
      const r = rig();
      r.store.open();
      r.store.start(rectFor("wide"));
      await r.start.reply(started(SEED, "wide", extra as never));
      expect(phase(r)).toBe("error:start");
    }
  });
});

describe("claiming", () => {
  it("claimed goes to the result from the claim; needsName to the name step", async () => {
    const result = replay(RULES, SEED, "wide", [])?.result;
    if (!result) throw new Error("no result");
    for (const needsName of [false, true]) {
      const r = rig();
      r.store.claim();
      expect(r.snap()).toEqual({ phase: "claiming" });
      expect(r.claim.inputs).toEqual([{ lang: "en" }]);
      await r.claim.reply({ state: "claimed", moved: 2, ...placed(result, { needsName }) });
      expect(r.snap()).toMatchObject({ phase: needsName ? "name" : "result", from: "claim", local: null });
    }
  });

  it("nothing opens this week's board; signed out goes to hidden", async () => {
    const r = rig();
    r.store.claim();
    await r.claim.reply({ state: "nothing" });
    expect(r.snap()).toMatchObject({ phase: "board", range: "week", back: null, board: "loading" });
    const q = rig();
    q.store.claim();
    await q.claim.reply({ state: "signed_out" });
    expect(phase(q)).toBe("hidden");
  });

  it("unavailable, a throw or no answer in 8 s is error: claim, and try again claims again", async () => {
    const r = rig();
    r.store.claim();
    await r.claim.reply({ state: "unavailable" });
    expect(phase(r)).toBe("error:claim");
    r.store.retry();
    expect(phase(r)).toBe("claiming");
    await r.claim.fail();
    expect(phase(r)).toBe("error:claim");
    r.store.retry();
    await r.clock.advance(8000);
    expect(phase(r)).toBe("error:claim");
    await r.claim.reply({ state: "nothing" });
    expect(phase(r)).toBe("error:claim");
    r.store.dismiss();
    expect(phase(r)).toBe("hidden");
  });

  it("claim only starts from hidden", async () => {
    const r = rig();
    r.store.open();
    r.store.claim();
    expect(phase(r)).toBe("invited");
  });
});

describe("calls that are not valid do nothing and never throw", () => {
  const calls: [string, (r: Rig) => void][] = [
    ["open", (r) => r.store.open()],
    ["dismiss", (r) => r.store.dismiss()],
    ["start", (r) => r.store.start(rectFor("wide"))],
    ["setRect", (r) => r.store.setRect(rectFor("wide"))],
    ["pointerDown", (r) => r.store.pointerDown(100, 200, r.clock.t)],
    ["frame", (r) => r.store.frame()],
    ["leave", (r) => r.store.leave()],
    ["retry", (r) => r.store.retry()],
    ["openBoard", (r) => r.store.openBoard("week")],
    ["closeBoard", (r) => r.store.closeBoard()],
    ["setHidden", (r) => r.store.setHidden(true)],
    ["claim", (r) => r.store.claim()],
    ["saveName", (r) => r.store.saveName("A", "B")],
    ["skipName", (r) => r.store.skipName()],
    ["editName", (r) => r.store.editName()],
    ["playAgain", (r) => r.store.playAgain()],
  ];

  async function finished(r: Rig, extra = {}) {
    await toPlaying(r, SEED);
    await endRound(r);
    const s = r.snap() as Extract<StarCatchSnapshot, { phase: "finishing" }>;
    await r.finish.reply(done(s.local, extra));
  }

  async function startAnswer(r: Rig, state: "busy" | "stale" | "off" | "unavailable") {
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply({ state });
  }

  const reach: Record<string, [(r: Rig) => Promise<void>, string[]]> = {
    hidden: [async () => undefined, ["open", "claim"]],
    invited: [async (r) => r.store.open(), ["dismiss", "start", "openBoard"]],
    "starting:request": [
      async (r) => {
        r.store.open();
        r.store.start(rectFor("wide"));
      },
      ["dismiss"],
    ],
    "starting:countdown": [
      async (r) => {
        r.store.open();
        r.store.start(rectFor("wide"));
        await r.start.reply(started(SEED));
      },
      ["dismiss"],
    ],
    playing: [async (r) => toPlaying(r, SEED), ["leave"]],
    finishing: [
      async (r) => {
        await toPlaying(r, SEED);
        await endRound(r);
      },
      [],
    ],
    result: [async (r) => finished(r), ["dismiss", "openBoard", "playAgain"]],
    name: [
      async (r) => finished(r, { needsName: true, shownAs: null, onBoard: false }),
      ["dismiss", "saveName", "skipName"],
    ],
    board: [
      async (r) => {
        r.store.open();
        await r.board.reply(boardOk("all"));
        r.store.openBoard("week");
        await r.board.reply(boardOk("week"));
      },
      ["dismiss", "closeBoard", "openBoard", "playAgain", "setHidden"],
    ],
    claiming: [async (r) => r.store.claim(), ["dismiss"]],
    "error:start": [async (r) => startAnswer(r, "unavailable"), ["dismiss", "retry"]],
    "error:rest": [async (r) => startAnswer(r, "busy"), ["dismiss", "retry"]],
    "error:off": [async (r) => startAnswer(r, "off"), ["dismiss"]],
    "error:stale": [async (r) => startAnswer(r, "stale"), ["dismiss"]],
    "error:save": [
      async (r) => {
        r.finish.auto = () => ({ state: "unavailable" });
        await toPlaying(r, SEED);
        await endRound(r);
        await r.clock.advance(56000);
      },
      ["dismiss", "retry"],
    ],
    "error:save-gone": [
      async (r) => {
        await toPlaying(r, SEED);
        await endRound(r);
        await r.finish.reply({ state: "expired" });
      },
      ["dismiss", "playAgain"],
    ],
    "error:refused": [
      async (r) => {
        await toPlaying(r, SEED);
        await endRound(r);
        await r.finish.reply({ state: "rejected" });
      },
      ["dismiss", "playAgain"],
    ],
    "error:claim": [
      async (r) => {
        r.store.claim();
        await r.claim.reply({ state: "unavailable" });
      },
      ["dismiss", "retry"],
    ],
  };

  it.each(Object.keys(reach))("in %s, every call that is not valid leaves the snapshot as it was and none throws", async (name) => {
    const [get, valid] = reach[name];
    for (const [method, run] of calls) {
      const r = rig();
      await get(r);
      expect(phase(r)).toBe(name);
      const before = r.snap();
      expect(() => run(r)).not.toThrow();
      await flush();
      if (valid.includes(method)) expect(r.snap(), `${method} in ${name}`).not.toBe(before);
      else expect(r.snap(), `${method} in ${name}`).toBe(before);
    }
  });

  it("the game is not explained: the store has no How to play handler, and no call from any phase enters a phase beyond the game's own", async () => {
    const phases = new Set(["hidden", "invited", "starting", "playing", "finishing", "result", "name", "board", "claiming", "error"]);
    const seen = new Set<string>();
    expect(Object.keys(rig().store).filter((key) => /how|help|rule|guide|tutorial/iu.test(key))).toEqual([]);
    for (const name of Object.keys(reach)) {
      for (const [, run] of calls) {
        const r = rig();
        r.store.subscribe(() => seen.add(r.snap().phase));
        await reach[name][0](r);
        run(r);
        await flush();
        seen.add(r.snap().phase);
      }
    }
    expect([...seen].filter((p) => !phases.has(p))).toEqual([]);
    expect(seen.has("invited")).toBe(true);
    expect(seen.has("starting")).toBe(true);
  });

  it.each(["error:refused", "error:save-gone", "error:start", "error:rest", "error:stale", "error:off", "error:save", "error:claim"])(
    "dismiss from %s reaches hidden",
    async (name) => {
      const r = rig();
      await reach[name][0](r);
      r.store.dismiss();
      expect(phase(r)).toBe("hidden");
      expect(r.store.frame()).toBeNull();
    },
  );

  it("garbage arguments never throw", async () => {
    const r = rig();
    const bad = { field: "square", s: Number.NaN, ox: 0, oy: 0, width: 0, height: 0 } as never;
    expect(() => r.store.setRect(bad)).not.toThrow();
    r.store.open();
    expect(() => r.store.start(bad)).not.toThrow();
    expect(phase(r)).toBe("invited");
    expect(() => r.store.openBoard("month" as never)).not.toThrow();
    expect(phase(r)).toBe("invited");
    await toPlaying(rig(), SEED);
    const q = rig();
    await toPlaying(q, SEED);
    expect(() => q.store.pointerDown(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN)).not.toThrow();
    expect(q.store.pointerDown(Number.NaN, 300, Number.NaN)).toBeNull();
  });

  it("a listener that throws does not break the store", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = rig();
    r.store.subscribe(() => {
      throw new Error("listener");
    });
    expect(() => r.store.open()).not.toThrow();
    expect(phase(r)).toBe("invited");
  });

  it("an unknown reply state is a type error and, at runtime, a start error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = rig();
    r.store.open();
    r.store.start(rectFor("wide"));
    await r.start.reply({ state: "maintenance" } as never);
    expect(phase(r)).toBe("error:start");
  });

  it("getServerSnapshot is hidden and stable; unsubscribe stops notices; dispose clears every timer", async () => {
    const r = rig();
    expect(r.store.getServerSnapshot()).toEqual({ phase: "hidden" });
    expect(r.store.getServerSnapshot()).toBe(r.store.getServerSnapshot());
    let n = 0;
    const off = r.store.subscribe(() => {
      n += 1;
    });
    r.store.open();
    off();
    r.store.dismiss();
    expect(n).toBe(1);
    await toPlaying(r, SEED);
    r.store.dispose();
    expect(r.clock.pending()).toBe(0);
    await r.clock.advance(70000);
    expect(r.finish.count).toBe(0);
  });
});

describe("a whole round played against a replaying server", () => {
  it.each(["wide", "tall"] as const)("%s: the finish payload replays to the result shown, catches of every kind", async (field) => {
    const seed = field === "wide" ? 7 : 11;
    const r = rig();
    r.finish.auto = serverFinish(seed, field);
    r.store.open();
    r.store.start(rectFor(field));
    await r.start.reply(started(seed, field));
    await r.clock.advance(1500);
    const seen: SimEvent[] = [];
    const answered: SimEvent[] = [];
    let empties = 0;
    for (let i = 0; i < 5000; i += 1) {
      await r.clock.advance(16);
      const f = r.store.frame();
      if (!f) break;
      seen.push(...f.events);
      if (r.snap().phase !== "playing") break;
      const t = Math.floor(f.t);
      const live = liveAt(f.round.stars, f.round.caught, t).sort(
        (a, b) => RULES.kinds[b.kind].rank - RULES.kinds[a.kind].rank,
      );
      if (i % 3 !== 0) continue;
      if (live.length > 0 && i % 40 !== 0) {
        const ev = tapStar(r, field, live[0], t);
        if (ev) answered.push(ev);
      } else if (empties < 6) {
        const c = emptyClient(field, t, seed);
        const ev = r.store.pointerDown(c.x, c.y, r.clock.t);
        if (ev) {
          answered.push(ev);
          if (ev.type === "empty") empties += 1;
        }
      }
    }
    await flush();
    await flush();
    const s = r.snap();
    if (s.phase !== "result") throw new Error(`not result: ${phase(r)}`);
    const sent = r.finish.inputs[0];
    expect(Object.keys(sent).sort()).toEqual(["runId", "taps"]);
    const server = replay(RULES, seed, field, sent.taps);
    expect(server).not.toBeNull();
    expect(s.local).toEqual(server?.result);
    expect(s.placed.result).toEqual(server?.result);
    expect(sent.taps.length / 3).toBe(answered.length);
    expect(server?.events.filter((e) => e.type !== "escape")).toEqual(answered);
    expect(seen).toEqual(server?.events);
    expect(server?.result.caught.gold).toBeGreaterThan(0);
    expect(server?.result.caught.rainbow).toBeGreaterThan(0);
    expect(server?.result.caught.star).toBeGreaterThan(30);
    expect(server?.result.emptyTaps).toBeGreaterThan(0);
  });
});

describe("the store file", () => {
  it("imports nothing from react, three, next or components/, and its only non-relative import is types", () => {
    const src = readFileSync(join(__dirname, "..", "store.ts"), "utf8");
    const file = ts.createSourceFile("store.ts", src, ts.ScriptTarget.Latest, true);
    const imports: { spec: string; typeOnly: boolean }[] = [];
    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        imports.push({ spec: node.moduleSpecifier.text, typeOnly: !!node.importClause?.isTypeOnly });
      }
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        imports.push({ spec: "dynamic import", typeOnly: false });
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "require") {
        imports.push({ spec: "require", typeOnly: false });
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    expect(imports.length).toBeGreaterThan(0);
    for (const { spec, typeOnly } of imports) {
      expect(spec).not.toMatch(/^(react|three|next)(\/|$)|(^|\/)components\/|^@\/components/);
      if (!spec.startsWith("./")) expect({ spec, typeOnly }).toEqual({ spec: "@/app/[lang]/explore/star-catch-actions", typeOnly: true });
    }
  });
});
