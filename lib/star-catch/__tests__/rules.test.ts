import { describe, expect, it } from "vitest";
import { FIELDS, type FieldId } from "../field";
import { multiplier, RULES } from "../rules";
import { createRound, end, replay, tap, tapAllowed, type SimEvent } from "../round";
import { buildStars } from "../schedule";
import golden from "./golden.json";
import { d2At } from "./helpers";

type Catch = SimEvent & { type: "catch" };
const FIELD_IDS: FieldId[] = ["wide", "tall"];

function scenario(name: string, field: FieldId) {
  const c = golden.cases.find((g) => g.name === `${name} (${field})`);
  if (!c) throw new Error(`no golden case ${name} (${field})`);
  const out = replay(RULES, c.seed, field, c.taps);
  if (!out) throw new Error(`${name}: replay refused`);
  const catches = out.events.filter((e): e is Catch => e.type === "catch");
  return { c, ...out, catches };
}

function partial(seed: number, field: FieldId, taps: readonly number[]) {
  const r = createRound(RULES, seed, field);
  for (let i = 0; i < taps.length; i += 3) if (!tap(r, taps[i], taps[i + 1], taps[i + 2])) throw new Error("refused");
  return r;
}

function expectedMult(combo: number): number {
  if (combo >= 32) return 5;
  if (combo >= 21) return 4;
  if (combo >= 12) return 3;
  if (combo >= 5) return 2;
  return 1;
}

describe("multiplier", () => {
  it("steps at 5, 12, 21 and 32 to x2..x5", () => {
    for (let c = 0; c < 60; c += 1) expect(multiplier(RULES, c)).toBe(expectedMult(c));
  });
});

describe.each(FIELD_IDS)("version 1 rules on %s", (field) => {
  const { w, h } = FIELDS[field];

  it("a round with no taps: everything escapes, four rainbows lost at x1, no sweep line", () => {
    const { result } = scenario("no taps, seed 0", field);
    expect(result.score).toBe(0);
    expect(result.taps).toBe(0);
    expect(result.spawned.gold).toBe(5);
    expect(result.spawned.rainbow).toBe(4);
    expect(result.escaped).toEqual(result.spawned);
    expect(result.rainbowLoss).toBe(4 * 150);
  });

  it("a tap on every star 300 ms after it spawns is a flawless round", () => {
    const { result } = scenario("each star 300 ms after it spawns, seed 20261220", field);
    expect(result.caught).toEqual(result.spawned);
    expect(result.emptyTaps).toBe(0);
    expect(result.steadyAim).toBe(800);
    expect(result.sweep).toBe(1000);
    expect(result.rainbowLoss).toBe(0);
    expect(result.score).toBeGreaterThanOrEqual(9000);
    expect(result.score).toBeLessThanOrEqual(14000);
  });

  it("empty taps 250 ms apart are all allowed and earn nothing", () => {
    const { result, events } = scenario("empty taps 250 ms apart", field);
    expect(result.taps).toBe(240);
    expect(result.emptyTaps).toBe(240);
    expect(result.score).toBe(0);
    expect(events.filter((e) => e.type === "empty").every((e) => e.combo === 0)).toBe(true);
  });

  it("climbs the combo ladder and drops one step per empty tap", () => {
    const { catches, events, result } = scenario("combo ladder, then one step down per empty tap", field);
    expect(catches.length).toBe(35);
    catches.forEach((ev, i) => {
      expect(ev.combo).toBe(i + 1);
      expect(ev.mult).toBe(expectedMult(i + 1));
      expect(ev.points).toBe(10 * expectedMult(i + 1));
      expect(ev.rush).toBe(false);
    });
    expect(events.filter((e) => e.type === "empty").map((e) => e.combo)).toEqual([21, 12, 5, 0, 0]);
    expect(result.bestCombo).toBe(35);
    expect(result.catchScore).toBe(catches.reduce((n, e) => n + e.points, 0));
  });

  it("a gold is scored after its +1, then jumps to the next step (0, 7, 15, 25 and 34)", () => {
    const { catches } = scenario("gold at combo 0, 7, 15, 25 and 34", field);
    const golds = catches.filter((e) => e.kind === "gold");
    expect(golds.map((g) => [g.combo, g.mult, g.points])).toEqual([
      [5, 1, 50],
      [12, 2, 100],
      [21, 3, 150],
      [32, 4, 200],
      [35, 5, 250],
    ]);
  });

  it("a gold at combo 4 makes 5 (x2) and stays there", () => {
    const { catches } = scenario("gold at combo 4", field);
    const g = catches.find((e) => e.kind === "gold")!;
    expect([g.combo, g.mult, g.points]).toEqual([5, 2, 100]);
  });

  it("a rainbow rush doubles for 6 s, restarts on a second rainbow, never stacks", () => {
    const { catches } = scenario("rainbow rush restarts and never stacks", field);
    expect(catches.map((e) => e.kind)).toEqual(["rainbow", "star", "rainbow", "star", "star"]);
    const [r0, s0, r1, s1, s2] = catches;
    expect(catches.map((e) => e.rush)).toEqual([false, true, true, true, false]);
    expect(r0.points).toBe(150);
    expect(s0.points).toBe(20);
    expect(r1.points).toBe(150 * 2);
    expect(s1.t).toBeGreaterThanOrEqual(r0.t + 6000);
    expect(s1.t).toBeLessThan(r1.t + 6000);
    expect(s2.t).toBeGreaterThanOrEqual(r1.t + 6000);
    expect(s2.t).toBeLessThan(r0.t + 12000);
    expect(s2.points).toBe(10 * expectedMult(5));
  });

  it("a near miss changes nothing, sets no lockout, and the rainbow still escapes", () => {
    const { c, events, result } = scenario("near miss on a rainbow, no lockout, then it escapes", field);
    const near = events.find((e) => e.type === "near")!;
    const nearAt = events.indexOf(near);
    const empty = events.find((e) => e.type === "empty")!;
    expect(events.indexOf(empty)).toBe(nearAt + 1);
    expect(empty.t).toBe(near.t + RULES.minTapGapMs);
    const before = partial(c.seed, field, c.taps.slice(0, 9));
    const after = partial(c.seed, field, c.taps.slice(0, 12));
    expect(after.combo).toBe(before.combo);
    expect(after.combo).toBe(3);
    expect(after.lockUntil).toBe(before.lockUntil);
    expect(after.catchScore).toBe(before.catchScore);
    expect(events.some((e) => e.type === "escape" && e.star === near.star)).toBe(true);
    expect(result.nearMisses).toBe(1);
    expect(result.emptyTaps).toBe(1);
    expect(result.escaped.rainbow).toBe(4);
  });

  it("an empty tap locks taps out for 250 ms, so a tap at 249 ms is refused", () => {
    const { c, events } = scenario("empty tap, then a tap 250 ms later", field);
    const empties = events.filter((e) => e.type === "empty");
    expect(empties.length).toBe(2);
    expect(empties[1].t - empties[0].t).toBe(250);
    const bad = [...c.taps];
    bad[bad.length - 3] -= 1;
    expect(replay(RULES, c.seed, field, bad)).toBeNull();
    const upTo = partial(c.seed, field, c.taps.slice(0, c.taps.length - 3));
    expect(tapAllowed(upTo, empties[0].t + 249, 0, 0)).toBe(false);
    expect(tapAllowed(upTo, empties[0].t + 250, 0, 0)).toBe(true);
  });

  it("allows taps 20 ms apart and refuses 19", () => {
    const { c, catches } = scenario("two catches 20 ms apart", field);
    expect(catches.length).toBe(2);
    expect(catches[1].t - catches[0].t).toBe(20);
    const bad = [...c.taps];
    bad[3] -= 1;
    expect(replay(RULES, c.seed, field, bad)).toBeNull();
  });

  it.each([
    [19, 0, 0],
    [20, 0, 800],
    [20, 13, 0],
    [20, 12, 40],
  ])("steady aim with %i catches and %i empty taps is %i", (catches, empties, aim) => {
    const { result } = scenario(`steady aim, ${catches} catches and ${empties} empty taps`, field);
    expect(result.caught.star).toBe(catches);
    expect(result.emptyTaps).toBe(empties);
    expect(result.steadyAim).toBe(aim);
    expect(result.score).toBe(result.catchScore + aim);
  });

  it("all four rainbows give the sweep and lose nothing", () => {
    const { result } = scenario("all four rainbows: the sweep", field);
    expect(result.caught.rainbow).toBe(4);
    expect(result.sweep).toBe(1000);
    expect(result.rainbowLoss).toBe(0);
    expect(result.score).toBe(result.catchScore + 1000);
  });

  it("one escaped rainbow costs 150 x mult, the undoubled catches after it, and the sweep", () => {
    const { result, catches, events } = scenario("rainbow loss, one escaped", field);
    const esc = events.find((e) => e.type === "escape" && e.kind === "rainbow")!;
    const inWindow = catches.filter((e) => e.t >= esc.t && e.t < esc.t + 6000);
    expect(inWindow.map((e) => [e.kind, e.points, e.rush])).toEqual([
      ["star", 10, false],
      ["star", 10, false],
      ["star", 10, false],
    ]);
    expect(result.escaped.rainbow).toBe(1);
    expect(result.sweep).toBe(0);
    expect(result.rainbowLoss).toBe(150 + 30 + 1000);
  });

  it("two escaped rainbows sum their losses with no sweep line", () => {
    const { result } = scenario("rainbow loss, two escaped", field);
    expect(result.escaped.rainbow).toBe(2);
    expect(result.rainbowLoss).toBe(150 + 20 + 150 + 10);
  });

  it("a catch inside two escaped rainbows' windows counts once", () => {
    const { result, catches, events } = scenario("rainbow loss, two escaped with overlapping windows", field);
    const [e0, e1] = events.filter((e) => e.type === "escape" && e.kind === "rainbow");
    expect(e1.t).toBeLessThan(e0.t + 6000);
    const stars = catches.filter((e) => e.kind === "star");
    expect(stars.map((e) => [e.points, e.rush])).toEqual([
      [10, false],
      [10, false],
    ]);
    expect(stars[0].t).toBeGreaterThanOrEqual(e0.t);
    expect(stars[0].t).toBeLessThan(e1.t);
    expect(stars[1].t).toBeGreaterThanOrEqual(e1.t);
    expect(stars[1].t).toBeLessThan(e0.t + 6000);
    expect(result.escaped.rainbow).toBe(2);
    expect(result.rainbowLoss).toBe(150 + 150 + 10 + 10);
  });

  it("catches a rainbow at its spawn ms and at endMs - 1, but not at endMs", () => {
    const { events, round } = scenario("rainbow at its spawn ms and at endMs - 1, and a tap at endMs", field);
    const [r0, r1, r2] = round.stars.filter((s) => s.kind === "rainbow");
    const c0 = events.find((e) => e.type === "catch" && e.star === r0.index) as Catch;
    const c1 = events.find((e) => e.type === "catch" && e.star === r1.index) as Catch;
    expect([c0.t, c0.d2]).toEqual([r0.spawnMs, 0]);
    expect([c1.t, c1.d2]).toEqual([r1.endMs - 1, 0]);
    const esc = events.findIndex((e) => e.type === "escape" && e.star === r2.index);
    const empty = events.findIndex((e) => e.type === "empty" && e.t === r2.endMs);
    expect(esc).toBeGreaterThanOrEqual(0);
    expect(empty).toBe(esc + 1);
  });

  it("a gold beats a nearer common star", () => {
    const { c, catches, round } = scenario("a gold beats a nearer common star", field);
    const [t, x, y] = c.taps;
    expect(catches[0].kind).toBe("gold");
    const star = round.stars.find((s) => s.kind === "star" && s.spawnMs <= t && t < s.endMs && d2At(s, t, x, y) <= s.radius * s.radius);
    expect(star).toBeDefined();
    expect(d2At(star!, t, x, y)).toBeLessThan(catches[0].d2);
  });

  it("refuses taps outside the field, off the integers, out of time, or past the cap", () => {
    const r = createRound(RULES, 5, field);
    expect(tapAllowed(r, 100, 0, 0)).toBe(true);
    expect(tapAllowed(r, 100, w, h)).toBe(true);
    expect(tapAllowed(r, 100, -1, 0)).toBe(false);
    expect(tapAllowed(r, 100, w + 1, 0)).toBe(false);
    expect(tapAllowed(r, 100, 0, -1)).toBe(false);
    expect(tapAllowed(r, 100, 0, h + 1)).toBe(false);
    expect(tapAllowed(r, 100.5, 0, 0)).toBe(false);
    expect(tapAllowed(r, 100, 0.5, 0)).toBe(false);
    expect(tapAllowed(r, Number.NaN, 0, 0)).toBe(false);
    expect(tapAllowed(r, -1, 0, 0)).toBe(false);
    expect(tapAllowed(r, 60000, 0, 0)).toBe(false);
    expect(tapAllowed(r, 59999, 0, 0)).toBe(true);
    expect(tap(r, 100, 0, 0)).toBe(true);
    expect(tapAllowed(r, 99, 0, 0)).toBe(false);
    r.taps = RULES.maxTaps;
    expect(tapAllowed(r, 59999, 0, 0)).toBe(false);
    r.taps = 1;
    end(r);
    expect(tapAllowed(r, 59999, 0, 0)).toBe(false);
    expect(replay(RULES, 5, field, [100, 0])).toBeNull();
  });

  it("draws paths as the issue states", () => {
    const short = Math.min(w, h);
    for (let seed = 0; seed < 200; seed += 1) {
      for (const s of buildStars(RULES, seed, field)) {
        if (s.kind === "rainbow") {
          const c2 = (s.x2 - s.x0) ** 2 + (s.y2 - s.y0) ** 2;
          expect(c2).toBeGreaterThanOrEqual(short * short);
          expect(c2 * 100).toBeLessThanOrEqual(144 * short * short);
          expect(s.y2).toBeGreaterThan(s.y0);
          for (const [px, py] of [[s.x0, s.y0], [s.x1, s.y1], [s.x2, s.y2]]) {
            expect(px >= 0 && px <= w && py >= 0 && py <= h).toBe(true);
          }
          continue;
        }
        expect(s.y0).toBe(-s.radius);
        expect(s.y2).toBe(h + s.radius);
        const lo = Math.floor((w * 8) / 100);
        const hi = Math.floor((w * 92) / 100);
        expect(s.x0 >= lo && s.x0 <= hi && s.x2 >= lo && s.x2 <= hi).toBe(true);
        expect(Math.abs(s.x2 - s.x0)).toBeLessThanOrEqual(Math.floor((w * 12) / 100));
        if (s.kind === "star") {
          expect(s.lifeMs).toBe(2800 - Math.floor(s.spawnMs / 100));
          expect(s.radius).toBe(field === "wide" ? 64 : 102);
        } else {
          expect(s.lifeMs).toBe(1700);
          expect(Math.abs(s.x1 - Math.floor((s.x0 + s.x2) / 2))).toBeLessThanOrEqual(Math.floor(w / 4));
        }
      }
    }
  });
});
