import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FIELDS, type FieldId } from "../field";
import { starX, starY } from "../path";
import { replay, type SimEvent } from "../round";
import { RULES } from "../rules";
import type { Star } from "../schedule";
import { TAP_CLAMP_MS, TAP_LATE_MS, type StarCatchSnapshot } from "../store";
import { fieldToView, fitField } from "../view";
import { done, flush, rig, started } from "./store-rig";

type Step = {
  dt: number;
  frame: boolean;
  aim: 0 | 1 | 2 | 3;
  pick: number;
  side: number;
  px: number;
  py: number;
  lag: number;
  stamp: 0 | 1 | 2;
};

const stepArb: fc.Arbitrary<Step> = fc.record({
  dt: fc.integer({ min: 0, max: 360 }),
  frame: fc.boolean(),
  aim: fc.constantFrom<0 | 1 | 2 | 3>(0, 1, 1, 2, 3),
  pick: fc.nat(),
  side: fc.integer({ min: -3, max: 3 }),
  px: fc.double({ min: -0.1, max: 1.1, noNaN: true }),
  py: fc.double({ min: -0.1, max: 1.1, noNaN: true }),
  lag: fc.integer({ min: 0, max: 400 }),
  stamp: fc.constantFrom<0 | 1 | 2>(0, 0, 0, 0, 1, 2),
});

const caseArb = fc.record({
  seed: fc.integer({ min: 0, max: 0xffffffff }),
  field: fc.constantFrom<FieldId>("wide", "tall"),
  region: fc.record({
    left: fc.integer({ min: 0, max: 200 }),
    top: fc.integer({ min: 0, max: 200 }),
    width: fc.integer({ min: 300, max: 1800 }),
    height: fc.integer({ min: 300, max: 1200 }),
  }),
  steps: fc.array(stepArb, { minLength: 340, maxLength: 560, size: "max" }),
});

function liveStars(stars: readonly Star[], caught: readonly boolean[], t: number): Star[] {
  return stars.filter((s) => !caught[s.index] && s.spawnMs <= t && t < s.endMs);
}

describe("store property", () => {
  it("the taps the store recorded replay to the result it showed, whatever the taps and frame times", async () => {
    const seen = { gold: 0, rainbow: 0, star: 0, empty: 0, near: 0, refused: 0, late: 0, lateCatch: 0, tooLate: 0, fullLength: 0, runs: 0 };
    await fc.assert(
      fc.asyncProperty(caseArb, async ({ seed, field, region, steps }) => {
        const rect = fitField(region, field);
        const { w, h } = FIELDS[field];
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

        const frameEvents: SimEvent[] = [];
        const accepted: SimEvent[] = [];
        let lastT = 0;
        let t0 = 0;
        for (const step of steps) {
          await r.clock.advance(step.dt);
          const f = r.store.frame();
          if (f) {
            frameEvents.push(...f.events);
            lastT = Math.floor(f.t);
            t0 = r.clock.t - f.t;
          }
          if (step.frame || !f || r.store.getSnapshot().phase !== "playing") continue;
          const t = Math.floor(f.t);
          let cx = region.left + step.px * region.width;
          let cy = region.top + step.py * region.height;
          if (step.aim !== 0) {
            let live = liveStars(f.round.stars, f.round.caught, t);
            if (step.aim === 3) {
              const rare = live.filter((s) => s.kind !== "star");
              if (rare.length > 0) live = rare;
            }
            if (live.length > 0) {
              const s = live[step.pick % live.length];
              const e = t - s.spawnMs;
              const off = step.aim === 2 ? Math.floor((s.radius * (10 + step.side * 3)) / 10) : step.side * 5;
              const p = fieldToView(rect, starX(s, e) + off, starY(s, e));
              cx = p.x;
              cy = p.y;
            }
          }
          if (step.lag > 0 && step.stamp === 0) await r.clock.advance(step.lag % 20);
          const stamp =
            step.stamp === 1 ? 1_700_000_000_000 + r.clock.t : step.stamp === 2 ? r.clock.t + step.lag : r.clock.t - step.lag;
          const ev = r.store.pointerDown(cx, cy, stamp);
          if (ev) accepted.push(ev);
          else seen.refused += 1;
          if (ev && step.stamp === 0) {
            const late = ev.t - Math.floor(stamp - t0);
            expect(late).toBeLessThanOrEqual(TAP_LATE_MS + 1);
            if (late > TAP_CLAMP_MS + 1) {
              expect(ev.type).toBe("catch");
              seen.lateCatch += 1;
            }
          }
          if (!ev && step.stamp === 0 && step.lag > TAP_LATE_MS) seen.tooLate += 1;
        }
        await r.clock.advance(RULES.durationMs + 2000);
        await flush();
        const tail = r.store.frame();
        if (tail) frameEvents.push(...tail.events);

        expect(r.finish.count).toBe(1);
        const sent = r.finish.inputs[0];
        expect(Object.keys(sent).sort()).toEqual(["runId", "taps"]);
        const snap = r.store.getSnapshot() as Extract<StarCatchSnapshot, { phase: "result" }>;
        expect(snap.phase).toBe("result");
        expect(served).not.toBeNull();
        const server = served as unknown as NonNullable<ReturnType<typeof replay>>;
        expect(snap.local).toEqual(server.result);
        expect(snap.placed.result).toEqual(server.result);
        expect(sent.taps.length).toBe(accepted.length * 3);
        expect(server.events.filter((e) => e.type !== "escape")).toEqual(accepted);
        for (let i = 0; i < sent.taps.length; i += 3) {
          expect(sent.taps[i]).toBe(accepted[i / 3].t);
          expect(sent.taps[i + 1]).toBeGreaterThanOrEqual(0);
          expect(sent.taps[i + 1]).toBeLessThanOrEqual(w);
          expect(sent.taps[i + 2]).toBeGreaterThanOrEqual(0);
          expect(sent.taps[i + 2]).toBeLessThanOrEqual(h);
        }
        expect(frameEvents).toEqual(server.events.slice(0, frameEvents.length));
        if (lastT >= 30000) expect(frameEvents.length).toBeGreaterThan(0);

        seen.runs += 1;
        seen.gold += server.result.caught.gold;
        seen.rainbow += server.result.caught.rainbow;
        seen.star += server.result.caught.star;
        seen.empty += server.result.emptyTaps;
        seen.near += server.result.nearMisses;
        if (lastT >= 55000) seen.fullLength += 1;
        if (sent.taps.length > 0 && sent.taps[sent.taps.length - 3] >= 50000) seen.late += 1;
      }),
      { numRuns: 150 },
    );
    expect(seen.runs).toBe(150);
    expect(seen.gold).toBeGreaterThan(0);
    expect(seen.rainbow).toBeGreaterThan(0);
    expect(seen.star).toBeGreaterThan(0);
    expect(seen.empty).toBeGreaterThan(0);
    expect(seen.near).toBeGreaterThan(0);
    expect(seen.refused).toBeGreaterThan(0);
    expect(seen.fullLength).toBeGreaterThan(100);
    expect(seen.late).toBeGreaterThan(100);
    expect(seen.lateCatch).toBeGreaterThan(0);
    expect(seen.tooLate).toBeGreaterThan(0);
  }, 120_000);
});
