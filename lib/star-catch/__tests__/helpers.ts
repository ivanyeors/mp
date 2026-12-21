import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FIELDS, type FieldId } from "../field";
import { reachAt, starX, starY } from "../path";
import { RULES } from "../rules";
import { createRound, tap, touch, type Round, type SimEvent } from "../round";
import type { Star } from "../schedule";

export const CORE_FILES = ["field.ts", "prng.ts", "rules.ts", "schedule.ts", "path.ts", "round.ts"];

export function coreSourceSha256(folder = ""): string {
  const dir = join(__dirname, "..", folder);
  const hash = createHash("sha256");
  for (const f of CORE_FILES) hash.update(`${f}\n${readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n")}\n`);
  return hash.digest("hex");
}

export function sha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function d2At(star: Star, t: number, x: number, y: number): number {
  let best = -1;
  for (const lag of RULES.hitLagsMs) {
    const e = t - lag - star.spawnMs;
    if (e < 0) continue;
    const dx = starX(star, e) - x;
    const dy = starY(star, e) - y;
    const d2 = dx * dx + dy * dy;
    if (best < 0 || d2 < best) best = d2;
  }
  return best;
}

export function reachNow(field: FieldId, star: Star, t: number): number {
  return reachAt(RULES.sky, field, star, starY(star, t - star.spawnMs));
}

export function hitAt(round: Round, star: Star, t: number, x: number, y: number): { hit: number; near: number } {
  const [hit, near] = touch(round, star, t, x, y);
  return { hit, near };
}

export function alive(star: Star, t: number): boolean {
  return star.spawnMs <= t && t < star.endMs;
}

export function posAt(star: Star, t: number): { x: number; y: number } {
  return { x: starX(star, t - star.spawnMs), y: starY(star, t - star.spawnMs) };
}

export function inField(field: FieldId, x: number, y: number): boolean {
  const { w, h } = FIELDS[field];
  return x >= 0 && x <= w && y >= 0 && y <= h;
}

export class Unfit extends Error {}

export interface Played {
  seed: number;
  field: FieldId;
  round: Round;
  taps: number[];
  at: number;
  press(t: number, x: number, y: number): SimEvent;
  canCatch(star: Star, t: number): boolean;
  catchStar(star: Star, t: number): SimEvent & { type: "catch" };
  empty(t: number): SimEvent & { type: "empty" };
  emptySpot(t: number): { x: number; y: number } | null;
  stars(kind: Star["kind"]): Star[];
}

export function play(seed: number, field: FieldId): Played {
  const round = createRound(RULES, seed, field);
  const taps: number[] = [];
  const { w, h } = FIELDS[field];
  const p: Played = {
    seed,
    field,
    round,
    taps,
    at: 0,
    press(t, x, y) {
      if (!tap(round, t, x, y)) throw new Unfit(`tap refused at ${t}`);
      taps.push(t, x, y);
      p.at = t;
      return round.events[round.events.length - 1];
    },
    canCatch(star, t) {
      const { x, y } = posAt(star, t);
      if (round.caught[star.index] || !alive(star, t) || !inField(field, x, y)) return false;
      if (t < round.lockUntil || t - round.lastTapMs < RULES.minTapGapMs || t < round.now) return false;
      return round.stars.every((s) => {
        if (s.index === star.index || round.caught[s.index] || !alive(s, t)) return true;
        return hitAt(round, s, t, x, y).hit < 0;
      });
    },
    catchStar(star, t) {
      if (!p.canCatch(star, t)) throw new Unfit(`star ${star.index} not cleanly catchable at ${t}`);
      const { x, y } = posAt(star, t);
      const ev = p.press(t, x, y);
      if (ev.type !== "catch" || ev.star !== star.index) throw new Unfit(`star ${star.index} not caught at ${t}`);
      return ev;
    },
    emptySpot(t) {
      for (let y = 0; y <= h; y += 50) {
        for (let x = 0; x <= w; x += 50) {
          const clear = round.stars.every((s) => {
            if (!alive(s, t)) return true;
            const near = hitAt(round, s, t, x, y);
            return near.hit < 0 && (s.kind !== "rainbow" || near.near < 0);
          });
          if (clear) return { x, y };
        }
      }
      return null;
    },
    empty(t) {
      const spot = p.emptySpot(t);
      if (!spot) throw new Unfit(`no empty spot at ${t}`);
      const ev = p.press(t, spot.x, spot.y);
      if (ev.type !== "empty") throw new Unfit(`tap at ${t} was not empty`);
      return ev;
    },
    stars(kind) {
      return round.stars.filter((s) => s.kind === kind);
    },
  };
  return p;
}

export function findSeed(from: number, field: FieldId, build: (p: Played) => void): Played {
  for (let seed = from; seed < from + 20000; seed += 1) {
    const p = play(seed, field);
    try {
      build(p);
      return p;
    } catch (e) {
      if (!(e instanceof Unfit)) throw e;
    }
  }
  throw new Error(`no seed from ${from} fits`);
}
