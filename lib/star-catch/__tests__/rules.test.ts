import { describe, expect, it } from "vitest";
import { FIELDS, type FieldId } from "../field";
import { multiplier, RULES } from "../rules";
import { createRound, end, replay, tap, tapAllowed, type SimEvent } from "../round";
import { starX, starY } from "../path";
import { buildStars } from "../schedule";
import golden from "./golden.json";
import { d2At, hitAt, play, posAt, reachNow } from "./helpers";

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

describe.each(FIELD_IDS)("version 2 rules on %s", (field) => {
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

  it("a tap on every star from 300 ms after it spawns is a flawless round, and one tap on a turquoise star leaves it to set", () => {
    const { result } = scenario("each star from 300 ms after it spawns, seed 20261220", field);
    expect(result.caught).toEqual({ ...result.spawned, turquoise: 0 });
    expect(result.spawned.turquoise).toBe(2);
    expect(result.escaped).toEqual({ star: 0, gold: 0, rainbow: 0, turquoise: 2 });
    expect(result.turquoiseTaps).toBe(2);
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
    const star = round.stars.find((s) => s.kind === "star" && s.spawnMs <= t && t < s.endMs && hitAt(round, s, t, x, y).hit >= 0);
    expect(star).toBeDefined();
    expect(d2At(star!, t, x, y)).toBeLessThan(catches[0].d2);
  });

  it.each([
    ["a rainbow beats a nearer gold", "gold"],
    ["a rainbow beats a nearer common star", "star"],
  ] as const)("%s", (name, loser) => {
    const { c, catches, round } = scenario(name, field);
    const [t, x, y] = c.taps;
    expect(catches.map((e) => e.kind)).toEqual(["rainbow"]);
    const other = round.stars.find(
      (s) => s.kind === loser && s.spawnMs <= t && t < s.endMs && hitAt(round, s, t, x, y).hit >= 0,
    );
    expect(other).toBeDefined();
    expect(d2At(other!, t, x, y)).toBeLessThan(catches[0].d2);
    expect(round.caught[other!.index]).toBe(false);
  });

  function twoStars(xa: number, xb: number) {
    const r = createRound(RULES, 1, field);
    const make = (index: number, x: number) => ({
      index,
      kind: "star" as const,
      spawnMs: 1000,
      lifeMs: 2000,
      endMs: 3000,
      radius: RULES.kinds.star.radius[field],
      curve: false,
      x0: x,
      y0: 0,
      x1: 0,
      y1: 0,
      x2: x,
      y2: h,
    });
    r.stars = [make(0, xa), make(1, xb)];
    r.escapeOrder = [0, 1];
    r.caught = [false, false];
    r.nextEscape = 0;
    return r;
  }

  it("of two common stars in reach the smaller d2 wins, whatever the index", () => {
    const mid = Math.floor(h / 2);
    const r = twoStars(530, 470);
    expect(tap(r, 2000, 490, mid)).toBe(true);
    const ev = r.events[r.events.length - 1] as Catch;
    expect(ev.type).toBe("catch");
    expect(ev.star).toBe(1);
    expect(hitAt(r, r.stars[0], 2000, 490, mid).hit).toBeGreaterThanOrEqual(0);
    expect(ev.d2).toBeLessThan(d2At(r.stars[0], 2000, 490, mid));
  });

  it("with equal d2 the lower index wins", () => {
    const mid = Math.floor(h / 2);
    for (const [xa, xb] of [
      [470, 530],
      [530, 470],
    ]) {
      const r = twoStars(xa, xb);
      expect(d2At(r.stars[0], 2000, 500, mid)).toBe(d2At(r.stars[1], 2000, 500, mid));
      expect(tap(r, 2000, 500, mid)).toBe(true);
      const ev = r.events[r.events.length - 1] as Catch;
      expect([ev.type, ev.star]).toEqual(["catch", 0]);
    }
  });

  it("a tap outside the radius at lag 0 but inside it at a later lag catches, and would not with lag 0 only", () => {
    const { c, catches, round } = scenario("a tap outside the radius now but inside it 16 to 48 ms ago catches", field);
    const [t, x, y] = c.taps;
    expect(catches.length).toBe(1);
    const s = round.stars[catches[0].star];
    const now = { x: starX(s, t - s.spawnMs), y: starY(s, t - s.spawnMs) };
    expect((now.x - x) ** 2 + (now.y - y) ** 2).toBeGreaterThan(reachNow(field, s, t) ** 2);
    expect(catches[0].d2).toBeLessThanOrEqual(reachNow(field, s, t - 48) ** 2);
    const lagFree = replay({ ...RULES, hitLagsMs: [0] }, c.seed, field, c.taps)!;
    expect(lagFree.events.some((e) => e.type === "catch")).toBe(false);
  });

  it("caps taps at maxTaps through replay; 600 legal taps cannot be reached under these rules, so the cap is shown on the densest legal play", () => {
    const p = play(3, field);
    const r = p.round;
    let t = 0;
    while (t < RULES.durationMs) {
      const rainbow = r.stars.find((s) => s.kind === "rainbow" && s.spawnMs <= t && t < s.endMs);
      let done = false;
      if (rainbow) {
        const pos = posAt(rainbow, t);
        const off = Math.floor((reachNow(field, rainbow, t) * 15) / 10);
        for (const [dx, dy] of [[0, -off], [0, off], [-off, 0], [off, 0]]) {
          const x = pos.x + dx;
          const y = pos.y + dy;
          if (!tapAllowed(r, t, x, y)) continue;
          const clear = r.stars.every((s) => s === rainbow || !(s.spawnMs <= t && t < s.endMs) || hitAt(r, s, t, x, y).hit < 0);
          const near = hitAt(r, rainbow, t, x, y);
          if (clear && near.hit < 0 && near.near >= 0) {
            p.press(t, x, y);
            done = true;
            break;
          }
        }
      }
      if (!done) {
        const target = r.stars.find((s) => s.kind === "star" && p.canCatch(s, t));
        if (target) {
          p.catchStar(target, t);
          done = true;
        }
      }
      if (!done) {
        const spot = p.emptySpot(t);
        if (spot && tapAllowed(r, t, spot.x, spot.y)) {
          p.press(t, spot.x, spot.y);
          done = true;
        }
      }
      t = done ? Math.max(t + RULES.minTapGapMs, r.lockUntil) : t + 1;
    }
    const k = p.taps.length / 3;
    expect(r.nearMisses).toBeGreaterThan(80);
    expect(k).toBeGreaterThan(380);
    expect(k).toBeLessThan(RULES.maxTaps);
    expect(replay(RULES, 3, field, p.taps)).not.toBeNull();
    expect(replay({ ...RULES, maxTaps: k }, 3, field, p.taps)).not.toBeNull();
    expect(replay({ ...RULES, maxTaps: k - 1 }, 3, field, p.taps)).toBeNull();
    const full = createRound(RULES, 3, field);
    full.taps = RULES.maxTaps - 1;
    expect(tap(full, 100, 0, 0)).toBe(true);
    expect(tapAllowed(full, 400, 0, 0)).toBe(false);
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

  it("draws every path across the sky dome to the horizon, with its kind's radius and a life in its span", () => {
    const hz = RULES.sky.horizon[field];
    for (let seed = 0; seed < 200; seed += 1) {
      for (const s of buildStars(RULES, seed, field)) {
        expect(s.curve).toBe(true);
        expect(s.y2).toBe(hz);
        expect(s.y0 <= s.y1 && s.y1 <= s.y2).toBe(true);
        expect(s.radius).toBe(RULES.kinds[s.kind].radius[field]);
        const side = s.x0 === -s.radius || s.x0 === w + s.radius;
        if (!side) expect(s.x0 >= Math.floor((w * 6) / 100) && s.x0 <= Math.floor((w * 94) / 100)).toBe(true);
        if (side) expect(s.y0 >= 0 && s.y0 <= Math.floor((hz * 40) / 100)).toBe(true);
        else expect(s.y0 === -s.radius || (s.y0 >= Math.floor((hz * 4) / 100) && s.y0 <= Math.floor((hz * 30) / 100))).toBe(true);
        expect(s.x2 >= Math.floor((w * 6) / 100) && s.x2 <= Math.floor((w * 94) / 100)).toBe(true);
        const span = s.kind === "star" ? RULES.spawn.star.lifeMs : RULES.spawn[s.kind].lifeMs;
        const floor = s.kind === "star" ? Math.floor((span[0] * (1000 - Math.floor(s.spawnMs / 400))) / 1000) : span[0];
        expect(s.lifeMs >= floor && s.lifeMs <= span[1]).toBe(true);
      }
    }
  });
});
