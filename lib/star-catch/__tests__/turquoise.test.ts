import { describe, expect, it } from "vitest";
import type { FieldId } from "../field";
import { multiplier, RULES } from "../rules";
import { advance, createRound, end, replay, tap, tapAllowed, type SimEvent } from "../round";
import { fieldToView } from "../view";
import golden from "./golden.json";
import { findSeed, hitAt, play, posAt, Unfit, type Played } from "./helpers";
import { catchCommon, mash } from "./scenarios";
import { done, rig, rectFor, started } from "./store-rig";

type Catch = SimEvent & { type: "catch" };
const FIELD_IDS: FieldId[] = ["wide", "tall"];
const HITS = RULES.kinds.turquoise.hits;
const VALUE = RULES.kinds.turquoise.value;

function scenario(name: string, field: FieldId) {
  const c = golden.cases.find((g) => g.name === `${name} (${field})`);
  if (!c) throw new Error(`no golden case ${name} (${field})`);
  const out = replay(RULES, c.seed, field, c.taps);
  if (!out) throw new Error(`${name}: replay refused`);
  return { c, ...out };
}

function on(events: SimEvent[], star: number): Catch[] {
  return events.filter((e): e is Catch => e.type === "catch" && e.star === star);
}

function lossFromRainbowsOnly(events: SimEvent[]): number {
  const ends = events.filter((e) => e.type === "escape" && e.kind === "rainbow");
  let loss = ends.reduce((sum, e) => sum + RULES.kinds.rainbow.value * (e.type === "escape" ? e.mult : 0), 0);
  for (const e of events) {
    if (e.type === "catch" && !e.rush && ends.some((x) => e.t >= x.t && e.t < x.t + RULES.rush.ms)) loss += e.points;
  }
  return ends.length === 1 ? loss + RULES.bonus.sweep : loss;
}

function turquoiseOf(p: Played, n: number) {
  return p.stars("turquoise")[n];
}

describe("the turquoise star's rules", () => {
  it("are 5 stardust a tap, 50 taps to catch it, two a round in windows that never overlap, below every other kind", () => {
    const k = RULES.kinds.turquoise;
    expect([k.value, k.hits, k.cueMs]).toEqual([5, 50, 0]);
    for (const other of ["star", "gold", "rainbow"] as const) {
      expect(k.rank).toBeLessThan(RULES.kinds[other].rank);
      expect(RULES.kinds[other].hits).toBe(1);
    }
    const [a, b] = RULES.spawn.turquoise.windows;
    expect(RULES.spawn.turquoise.windows.length).toBe(2);
    expect(a[1] + RULES.spawn.turquoise.lifeMs[1]).toBeLessThanOrEqual(b[0]);
    expect(b[1] + RULES.spawn.turquoise.lifeMs[1]).toBeLessThanOrEqual(RULES.durationMs);
  });
});

describe.each(FIELD_IDS)("a turquoise star on %s", (field) => {
  it("50 taps catch it fully: it is then caught and gone, and never escapes", () => {
    const { c, events, result, round } = scenario("turquoise: 50 taps catch it fully", field);
    const tq = round.stars.find((s) => s.kind === "turquoise")!;
    const taps = on(events, tq.index);
    expect(taps.map((e) => e.hits)).toEqual(Array.from({ length: HITS }, (_, i) => i + 1));
    expect(round.caught[tq.index]).toBe(true);
    expect(round.hits[tq.index]).toBe(HITS);
    expect(result.caught.turquoise).toBe(1);
    expect(result.turquoiseTaps).toBe(HITS);
    expect(events.some((e) => e.type === "escape" && e.star === tq.index)).toBe(false);
    expect(result.escaped.turquoise).toBe(1);

    const r = createRound(RULES, c.seed, field);
    for (let i = 0; i < c.taps.length; i += 3) tap(r, c.taps[i], c.taps[i + 1], c.taps[i + 2]);
    const t = c.taps[c.taps.length - 3] + 60;
    const at = posAt(tq, t);
    expect(t).toBeLessThan(tq.endMs);
    expect(tap(r, t, at.x, at.y)).toBe(true);
    const after = r.events[r.events.length - 1];
    expect(after.type === "catch" && after.star === tq.index).toBe(false);
    expect(r.hits[tq.index]).toBe(HITS);
  });

  it("49 taps and then it sets: it escapes, with no penalty, keeping every tap's stardust", () => {
    const { events, result, round } = scenario("turquoise: 49 taps, then it sets", field);
    const tq = round.stars.filter((s) => s.kind === "turquoise")[1];
    const taps = on(events, tq.index);
    expect(taps.length).toBe(HITS - 1);
    expect(round.caught[tq.index]).toBe(false);
    const escape = events.find((e) => e.type === "escape" && e.star === tq.index);
    expect(escape).toMatchObject({ type: "escape", t: tq.endMs, kind: "turquoise" });
    expect(result.caught.turquoise).toBe(0);
    expect(result.escaped.turquoise).toBe(2);
    expect(result.turquoiseTaps).toBe(HITS - 1);
    const earned = events.filter((e): e is Catch => e.type === "catch").reduce((sum, e) => sum + e.points, 0);
    expect(result.catchScore).toBe(earned);
    expect(taps.reduce((sum, e) => sum + e.points, 0)).toBeGreaterThan(0);
    expect(result.score).toBe(result.catchScore + result.steadyAim + result.sweep);
    expect(result.rainbowLoss).toBe(lossFromRainbowsOnly(events));
    expect(escape?.type === "escape" && escape.combo).toBe(round.combo);
  });

  it("the escape leaves the combo where the taps took it", () => {
    const p = findSeed(1900, field, (q) => {
      const tq = turquoiseOf(q, 1);
      mash(q, tq, HITS - 1, tq.spawnMs + 300);
    });
    const tq = turquoiseOf(p, 1);
    const combo = p.round.combo;
    expect(combo).toBeGreaterThanOrEqual(HITS - 1);
    advance(p.round, tq.endMs);
    expect(p.round.events.find((e) => e.type === "escape" && e.star === tq.index)).toMatchObject({ kind: "turquoise", combo });
    expect(p.round.combo).toBe(combo);
    expect(p.round.lockUntil).toBeLessThanOrEqual(tq.endMs);
  });

  it("every tap scores 5 x multiplier x rush and builds the combo by one", () => {
    for (const name of ["turquoise: 50 taps catch it fully", "turquoise: 49 taps, then it sets", "turquoise mashed in a rainbow rush"]) {
      const { events } = scenario(name, field);
      let combo = 0;
      let rushed = 0;
      for (const e of events) {
        if (e.type === "empty") combo = e.combo;
        if (e.type !== "catch") continue;
        if (e.kind === "turquoise") {
          expect(e.combo).toBe(combo + 1);
          expect(e.mult).toBe(multiplier(RULES, e.combo));
          expect(e.points).toBe(VALUE * e.mult * (e.rush ? RULES.rush.times : 1));
          if (e.rush) rushed += 1;
        }
        combo = e.combo;
      }
      if (name.includes("rush")) expect(rushed).toBeGreaterThanOrEqual(10);
    }
  });

  it("another star under the same tap wins, even with the tap nearer the turquoise star", () => {
    const { c, events, round } = scenario("a common star under a tap nearer the turquoise star wins", field);
    const ev = events.find((e): e is Catch => e.type === "catch")!;
    expect(ev.kind).toBe("star");
    const t = c.taps[0];
    const tq = round.stars.find((s) => s.kind === "turquoise" && s.spawnMs <= t && t < s.endMs)!;
    expect(hitAt(round, tq, t, c.taps[1], c.taps[2]).hit).toBeGreaterThanOrEqual(0);
    expect(hitAt(round, tq, t, c.taps[1], c.taps[2]).hit).toBeLessThan(ev.d2);
    expect(round.hits[tq.index]).toBe(0);

    for (const kind of ["gold", "rainbow"] as const) {
      const p = findSeed(2200, field, (q) => {
        for (const tqs of q.stars("turquoise")) {
          for (const o of q.stars(kind)) {
            for (let tt = Math.max(tqs.spawnMs, o.spawnMs) + 20; tt < Math.min(tqs.endMs, o.endMs); tt += 5) {
              const a = posAt(tqs, tt);
              const b = posAt(o, tt);
              for (const k of [5, 4, 3, 2, 1]) {
                const x = Math.floor((a.x * k + b.x * (10 - k)) / 10);
                const y = Math.floor((a.y * k + b.y * (10 - k)) / 10);
                if (x < 0 || y < 0 || hitAt(q.round, tqs, tt, x, y).hit < 0 || hitAt(q.round, o, tt, x, y).hit < 0) continue;
                const ev2 = q.press(tt, x, y);
                if (ev2.type !== "catch" || ev2.star !== o.index) throw new Error(`the turquoise star took a tap that also reached a ${kind} star`);
                return;
              }
            }
          }
        }
        throw new Unfit(`no ${kind} star crosses a turquoise star`);
      });
      expect(p.round.events.find((e) => e.type === "catch")).toMatchObject({ kind });
    }
  });

  it("taps on it obey the minimum gap, the empty-tap lockout and maxTaps", () => {
    const p = findSeed(2300, field, (q) => {
      const tq = turquoiseOf(q, 0);
      mash(q, tq, 3, tq.spawnMs + 400);
      const t = q.at + 40;
      if (!q.canCatch(tq, t) || !q.canCatch(tq, t + 260) || !q.emptySpot(t + 20)) throw new Unfit("not clear");
    });
    const tq = turquoiseOf(p, 0);
    const r = p.round;
    const t = p.at;
    const at = posAt(tq, t + RULES.minTapGapMs - 1);
    expect(tapAllowed(r, t + RULES.minTapGapMs - 1, at.x, at.y)).toBe(false);
    expect(tap(r, t + RULES.minTapGapMs - 1, at.x, at.y)).toBe(false);
    expect(r.hits[tq.index]).toBe(3);
    const ev = p.empty(t + RULES.minTapGapMs);
    expect(ev.type).toBe("empty");
    const near = posAt(tq, ev.t + RULES.combo.emptyLockMs - 1);
    expect(tap(r, ev.t + RULES.combo.emptyLockMs - 1, near.x, near.y)).toBe(false);
    expect(r.hits[tq.index]).toBe(3);
    const ok = p.catchStar(tq, ev.t + RULES.combo.emptyLockMs);
    expect(ok).toMatchObject({ kind: "turquoise", hits: 4 });

    const capped = { ...RULES, maxTaps: 30 };
    const q = createRound(capped, p.seed, field);
    const tq2 = q.stars[tq.index];
    let landed = 0;
    for (let tt = tq2.spawnMs + 400; tt < tq2.endMs && landed < 40; tt += 60) {
      const a = posAt(tq2, tt);
      if (a.x < 0 || a.y < 0 || hitAt(q, tq2, tt, a.x, a.y).hit < 0) continue;
      if (q.stars.some((s) => s !== tq2 && !q.caught[s.index] && s.spawnMs <= tt && tt < s.endMs && hitAt(q, s, tt, a.x, a.y).hit >= 0)) continue;
      if (tap(q, tt, a.x, a.y)) landed += 1;
    }
    expect(landed).toBe(30);
    expect(q.taps).toBe(30);
    expect(q.hits[tq2.index]).toBe(30);
    const res = end(q);
    expect(res.caught.turquoise).toBe(0);
    expect(res.turquoiseTaps).toBe(30);
  });

  it("the server's replay of a live round's taps equals what the round showed", async () => {
    const seed = 20261221;
    const rect = rectFor(field);
    const r = rig();
    let served: ReturnType<typeof replay> = null;
    r.finish.auto = (input) => {
      served = replay(RULES, seed, field, input.taps);
      return served ? done(served.result) : { state: "rejected" };
    };
    r.store.open();
    r.store.start(rect);
    await r.start.reply(started(seed, field));
    await r.clock.advance(1500);
    let turquoiseTaps = 0;
    for (let step = 0; step < 1400; step += 1) {
      await r.clock.advance(23 + (step % 7) * 11);
      const f = r.store.frame();
      if (!f || r.store.getSnapshot().phase !== "playing") break;
      const t = Math.floor(f.t);
      const tq = f.round.stars.find((s) => s.kind === "turquoise" && s.spawnMs <= t && t < s.endMs && !f.round.caught[s.index]);
      const any = f.round.stars.find((s) => s.spawnMs <= t && t < s.endMs && !f.round.caught[s.index]);
      const target = tq ?? (step % 4 === 0 ? any : undefined);
      if (!target) continue;
      const pos = posAt(target, t);
      const off = (step % 9) - 4;
      const p = fieldToView(rect, pos.x + off * 3, pos.y - off * 2);
      const ev = r.store.pointerDown(p.x, p.y, r.clock.t);
      if (ev?.type === "catch" && ev.kind === "turquoise") turquoiseTaps += 1;
    }
    await r.clock.advance(RULES.durationMs + 2000);
    const snap = r.snap();
    expect(snap.phase).toBe("result");
    if (snap.phase !== "result") return;
    expect(served).not.toBeNull();
    expect(snap.placed.result).toEqual(snap.local);
    expect(served!.result).toEqual(snap.local);
    expect(turquoiseTaps).toBeGreaterThan(20);
    expect(snap.local!.turquoiseTaps).toBe(turquoiseTaps);
  });
});

describe.each(FIELD_IDS)("steady aim with turquoise stars on %s", (field) => {
  it("counts each turquoise star once: 30 catches and 30 empty taps earn none, with or without 100 turquoise taps", () => {
    const p = findSeed(2400, field, (q) => {
      for (let i = 0; i < 30; i += 1) q.empty(i * RULES.combo.emptyLockMs);
      const [a, b] = q.stars("turquoise");
      mash(q, a, HITS, a.spawnMs + 300);
      catchCommon(q, 15, q.at, b.spawnMs);
      mash(q, b, HITS, b.spawnMs + 300);
      catchCommon(q, 15, q.at);
    });
    const result = end(p.round);
    const ordinary = p.round.events.filter((e) => e.type === "catch" && e.kind !== "turquoise").length;
    expect([ordinary, result.emptyTaps, result.nearMisses, result.turquoiseTaps, result.caught.turquoise]).toEqual([30, 30, 0, 100, 2]);
    expect(RULES.bonus).toMatchObject({ steadyMinCatches: 20, steadyPer: 20, steadyFloorPct: 60 });
    expect(Math.floor((100 * (30 + 2)) / (30 + 2 + 30))).toBe(51);
    expect(result.steadyAim).toBe(0);
    expect(result.score).toBe(result.catchScore + result.sweep);

    const served = replay(RULES, p.seed, field, p.taps);
    expect(served?.result).toEqual(result);
  });

  it("taps after a turquoise star's first neither raise nor lower it", () => {
    const build = (taps: number) => (q: Played) => {
      for (let i = 0; i < 10; i += 1) q.empty(i * RULES.combo.emptyLockMs);
      const [a, b] = q.stars("turquoise");
      mash(q, a, taps, a.spawnMs + 300);
      catchCommon(q, 15, q.at, b.spawnMs);
      mash(q, b, taps, b.spawnMs + 300);
      catchCommon(q, 15, q.at);
    };
    const mashed: Played[] = [];
    const once = findSeed(2500, field, (q) => {
      build(1)(q);
      const m = play(q.seed, field);
      build(40)(m);
      mashed.push(m);
    });
    const one = end(once.round);
    const forty = end(mashed[mashed.length - 1].round);
    expect([one.turquoiseTaps, forty.turquoiseTaps]).toEqual([2, 80]);
    expect(Math.floor((100 * (30 + 2)) / (30 + 2 + 10))).toBe(76);
    expect(one.steadyAim).toBe(20 * (76 - 60));
    expect(forty.steadyAim).toBe(one.steadyAim);
  });
});
