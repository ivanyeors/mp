import type { FieldId } from "../field";
import { RULES } from "../rules";
import type { SimEvent } from "../round";
import type { Star } from "../schedule";
import { d2At, findSeed, hitAt, inField, play, posAt, reachNow, Unfit, type Played } from "./helpers";

type Catch = SimEvent & { type: "catch" };

export interface Built {
  name: string;
  seed: number;
  field: FieldId;
  taps: number[];
}

export function catchCommon(p: Played, n: number, after: number, before = RULES.durationMs): Catch[] {
  const out: Catch[] = [];
  for (const s of p.stars("star")) {
    if (out.length === n) break;
    for (const de of [300, 500, 700, 900]) {
      const t = Math.max(s.spawnMs + de, p.at + RULES.minTapGapMs, after, p.round.lockUntil);
      if (t >= before) break;
      if (p.canCatch(s, t)) {
        out.push(p.catchStar(s, t));
        break;
      }
    }
  }
  if (out.length < n) throw new Unfit(`only ${out.length} of ${n} stars between ${after} and ${before}`);
  return out;
}

function earliest(p: Played, from: number): number {
  return Math.max(from, p.at + RULES.minTapGapMs, p.round.lockUntil);
}

const SCENARIOS: { name: string; from: number; field: FieldId; build: (p: Played) => void }[] = [];

function add(name: string, from: number, fields: FieldId[], build: (p: Played) => void) {
  for (const field of fields) SCENARIOS.push({ name: `${name} (${field})`, from, field, build });
}

const BOTH: FieldId[] = ["wide", "tall"];

add("no taps, seed 0", 0, BOTH, () => {});
add("no taps, seed 4294967295", 4294967295, BOTH, () => {});

add("each star from 300 ms after it spawns, seed 20261220", 20261220, BOTH, (p) => {
  for (const s of p.round.stars) {
    let t = Math.max(s.spawnMs + 300, p.at + RULES.minTapGapMs);
    while (t < s.endMs && !p.canCatch(s, t)) t += 10;
    if (t >= s.endMs) throw new Unfit(`star ${s.index} not cleanly catchable`);
    p.catchStar(s, t);
  }
});

add("empty taps 250 ms apart", 7, BOTH, (p) => {
  for (let t = 0; t < RULES.durationMs; t += RULES.combo.emptyLockMs) {
    const spot = p.emptySpot(t);
    if (spot) p.empty(t);
  }
});

add("combo ladder, then one step down per empty tap", 100, BOTH, (p) => {
  catchCommon(p, 35, 0, 55000);
  for (let i = 0; i < 5; i += 1) p.empty(earliest(p, 0));
});

add("gold at combo 0, 7, 15, 25 and 34", 200, BOTH, (p) => {
  const golds = p.stars("gold");
  const lead = [0, 2, 3, 4, 2];
  for (let i = 0; i < 5; i += 1) {
    const g = golds[i];
    catchCommon(p, lead[i], p.at, g.spawnMs);
    let done = false;
    for (const de of [200, 400, 600, 800, 1000]) {
      const t = earliest(p, g.spawnMs + de);
      if (p.canCatch(g, t)) {
        p.catchStar(g, t);
        done = true;
        break;
      }
    }
    if (!done) throw new Unfit("gold not catchable");
  }
});

add("gold at combo 4", 300, BOTH, (p) => {
  const g = p.stars("gold")[0];
  catchCommon(p, 4, 0, g.spawnMs);
  const t = earliest(p, g.spawnMs + 400);
  p.catchStar(g, t);
});

add("rainbow rush restarts and never stacks", 400, BOTH, (p) => {
  const [r0, r1] = p.stars("rainbow");
  const t0 = r0.spawnMs + Math.floor(r0.lifeMs / 2);
  const t1 = r1.spawnMs + 100;
  if (t1 - t0 >= RULES.rush.ms - 200) throw new Unfit("rainbows too far apart");
  p.catchStar(r0, t0);
  catchCommon(p, 1, t0 + 20, t1);
  p.catchStar(r1, earliest(p, t1));
  const t1c = p.at;
  catchCommon(p, 1, t0 + RULES.rush.ms, t1c + RULES.rush.ms);
  catchCommon(p, 1, t1c + RULES.rush.ms, t0 + 2 * RULES.rush.ms);
});

add("near miss on a rainbow, no lockout, then it escapes", 500, BOTH, (p) => {
  const r = p.stars("rainbow")[0];
  catchCommon(p, 3, 0, r.spawnMs);
  const t = earliest(p, r.spawnMs + Math.floor(r.lifeMs / 2));
  const { x, y } = posAt(r, t);
  const off = Math.floor((reachNow(p.field, r, t) * 16) / 10);
  const ny = y - off >= 0 ? y - off : y + off;
  const ev = p.press(t, x, ny);
  if (ev.type !== "near" || ev.star !== r.index) throw new Unfit("not a near miss");
  p.empty(t + RULES.minTapGapMs);
});

add("empty tap, then a tap 250 ms later", 600, BOTH, (p) => {
  catchCommon(p, 3, 0, 20000);
  const ev = p.empty(earliest(p, 0));
  const spot = p.emptySpot(ev.t + RULES.combo.emptyLockMs);
  if (!spot) throw new Unfit("no spot");
  p.press(ev.t + RULES.combo.emptyLockMs, spot.x, spot.y);
});

add("two catches 20 ms apart", 700, BOTH, (p) => {
  const stars = p.stars("star");
  for (let i = 0; i + 1 < stars.length; i += 1) {
    const a = stars[i];
    const b = stars[i + 1];
    const t = Math.max(a.spawnMs, b.spawnMs) + 300;
    if (p.canCatch(a, t) && t + RULES.minTapGapMs < a.endMs) {
      p.catchStar(a, t);
      if (!p.canCatch(b, t + RULES.minTapGapMs)) throw new Unfit("second not catchable");
      p.catchStar(b, t + RULES.minTapGapMs);
      return;
    }
  }
  throw new Unfit("no pair");
});

for (const [catches, empties] of [
  [19, 0],
  [20, 0],
  [20, 13],
  [20, 12],
]) {
  add(`steady aim, ${catches} catches and ${empties} empty taps`, 800, BOTH, (p) => {
    for (let i = 0; i < empties; i += 1) p.empty(i * RULES.combo.emptyLockMs);
    catchCommon(p, catches, 0, 50000);
  });
}

add("all four rainbows: the sweep", 900, BOTH, (p) => {
  for (const r of p.stars("rainbow")) p.catchStar(r, earliest(p, r.spawnMs + 300));
});

add("rainbow loss, one escaped", 1000, BOTH, (p) => {
  const [r0, r1, r2, r3] = p.stars("rainbow");
  catchCommon(p, 3, r0.endMs, r0.endMs + 3000);
  const t1 = earliest(p, r1.spawnMs + 300);
  if (t1 < r0.endMs + RULES.rush.ms) throw new Unfit("r1 inside r0's window");
  p.catchStar(r1, t1);
  p.catchStar(r2, earliest(p, r2.spawnMs + 300));
  p.catchStar(r3, earliest(p, r3.spawnMs + 300));
});

add("rainbow loss, two escaped", 1100, BOTH, (p) => {
  const [r0, r1, r2, r3] = p.stars("rainbow");
  if (r1.endMs < r0.endMs + RULES.rush.ms) throw new Unfit("windows overlap");
  catchCommon(p, 2, r0.endMs, r0.endMs + 3000);
  catchCommon(p, 1, r1.endMs, r1.endMs + 3000);
  const t2 = earliest(p, r2.spawnMs + 300);
  if (t2 < r1.endMs + RULES.rush.ms) throw new Unfit("r2 inside r1's window");
  p.catchStar(r2, t2);
  p.catchStar(r3, earliest(p, r3.spawnMs + 300));
});

add("rainbow loss, two escaped with overlapping windows", 1150, BOTH, (p) => {
  const [r0, r1, r2, r3] = p.stars("rainbow");
  if (r1.endMs >= r0.endMs + RULES.rush.ms - 400) throw new Unfit("windows do not overlap enough");
  catchCommon(p, 1, r0.endMs, r1.endMs);
  catchCommon(p, 1, r1.endMs, r0.endMs + RULES.rush.ms);
  const t2 = earliest(p, r2.spawnMs + 300);
  if (t2 < r1.endMs + RULES.rush.ms) throw new Unfit("r2 inside r1's window");
  p.catchStar(r2, t2);
  p.catchStar(r3, earliest(p, r3.spawnMs + 300));
});

add("rainbow at its spawn ms and at endMs - 1, and a tap at endMs", 1200, BOTH, (p) => {
  const [r0, r1, r2] = p.stars("rainbow");
  p.catchStar(r0, r0.spawnMs);
  p.catchStar(r1, r1.endMs - 1);
  const last = posAt(r2, r2.endMs - 1);
  const ev = p.press(r2.endMs, last.x, last.y);
  if (ev.type !== "empty") throw new Unfit("not empty at endMs");
});

add("a gold beats a nearer common star", 1300, BOTH, (p) => {
  for (const g of p.stars("gold")) {
    for (let t = g.spawnMs + 100; t < g.endMs - 100; t += 10) {
      const gp = posAt(g, t);
      for (const s of p.stars("star")) {
        if (s.spawnMs > t || s.endMs <= t) continue;
        const sp = posAt(s, t);
        const dx = sp.x - gp.x;
        const dy = sp.y - gp.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 400 || d2 > (g.radius * 3) * (g.radius * 3)) continue;
        const x = Math.floor((gp.x * 4 + sp.x * 6) / 10);
        const y = Math.floor((gp.y * 4 + sp.y * 6) / 10);
        const dg = d2At(g, t, x, y);
        const ds = d2At(s, t, x, y);
        if (hitAt(p.round, g, t, x, y).hit < 0 || ds >= dg || x < 0 || y < 0) continue;
        if (t < earliest(p, 0)) continue;
        const ev = p.press(t, x, y);
        if (ev.type !== "catch" || ev.star !== g.index) throw new Unfit("gold not chosen");
        return;
      }
    }
  }
  throw new Unfit("no overlap");
});

function contest(p: Played, winKind: Star["kind"], loseKind: Star["kind"]) {
  const pairs: [Star, Star][] = [];
  for (const a of p.stars(winKind)) for (const b of p.stars(loseKind)) if (a.index !== b.index) pairs.push([a, b]);
  for (const [win, lose] of pairs) {
    const from = Math.max(win.spawnMs, lose.spawnMs) + 60;
    const to = Math.min(win.endMs, lose.endMs) - 60;
    for (let t = from; t < to; t += 10) {
      const wp = posAt(win, t);
      const lp = posAt(lose, t);
      const dx = lp.x - wp.x;
      const dy = lp.y - wp.y;
      if (dx * dx + dy * dy < 400) continue;
      const k = winKind === loseKind ? 4 : 6;
      const x = Math.floor((wp.x * (10 - k) + lp.x * k) / 10);
      const y = Math.floor((wp.y * (10 - k) + lp.y * k) / 10);
      if (!inField(p.field, x, y)) continue;
      const dw = d2At(win, t, x, y);
      const dl = d2At(lose, t, x, y);
      if (hitAt(p.round, win, t, x, y).hit < 0 || hitAt(p.round, lose, t, x, y).hit < 0) continue;
      if (winKind === loseKind ? dw >= dl : dl >= dw) continue;
      const others = p.round.stars.some(
        (s) => s !== win && s !== lose && s.spawnMs <= t && t < s.endMs && hitAt(p.round, s, t, x, y).near >= 0,
      );
      if (others) continue;
      const ev = p.press(t, x, y);
      if (ev.type !== "catch" || ev.star !== win.index) throw new Unfit("wrong winner");
      return;
    }
  }
  throw new Unfit("no overlap");
}

add("a rainbow beats a nearer gold", 1400, BOTH, (p) => contest(p, "rainbow", "gold"));
add("a rainbow beats a nearer common star", 1500, BOTH, (p) => contest(p, "rainbow", "star"));

add("a tap outside the radius now but inside it 16 to 48 ms ago catches", 1700, BOTH, (p) => {
  for (const s of p.stars("star")) {
    for (const de of [400, 700, 1000]) {
      const t = s.spawnMs + de;
      const now = posAt(s, t);
      const back = posAt(s, t - 48);
      const dx = back.x - now.x;
      const dy = back.y - now.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 8) continue;
      const back48 = reachNow(p.field, s, t - 48);
      const x = back.x + Math.round((dx * (back48 - 2)) / len);
      const y = back.y + Math.round((dy * (back48 - 2)) / len);
      const lag0 = (now.x - x) ** 2 + (now.y - y) ** 2;
      const r0 = reachNow(p.field, s, t);
      if (!inField(p.field, x, y) || lag0 <= r0 * r0 || hitAt(p.round, s, t, x, y).hit < 0) continue;
      const others = p.round.stars.some((o) => o !== s && o.spawnMs <= t && t < o.endMs && hitAt(p.round, o, t, x, y).near >= 0);
      if (others) continue;
      p.press(t, x, y);
      return;
    }
  }
  throw new Unfit("no lag case");
});

export function mash(p: Played, star: Star, n: number, from: number, gap = 60): Catch[] {
  const out: Catch[] = [];
  for (let t = earliest(p, from); out.length < n; t += gap) {
    if (t >= star.endMs) throw new Unfit(`turquoise ${star.index}: ${out.length} of ${n} taps before it set`);
    t = earliest(p, t);
    if (p.canCatch(star, t)) out.push(p.catchStar(star, t));
  }
  return out;
}

add("turquoise: 50 taps catch it fully", 1800, BOTH, (p) => {
  const tq = p.stars("turquoise")[0];
  mash(p, tq, RULES.kinds.turquoise.hits, tq.spawnMs + 300);
});

add("turquoise: 49 taps, then it sets", 1900, BOTH, (p) => {
  const tq = p.stars("turquoise")[1];
  catchCommon(p, 6, tq.spawnMs - 4000, tq.spawnMs);
  mash(p, tq, RULES.kinds.turquoise.hits - 1, tq.spawnMs + 300);
});

add("turquoise mashed in a rainbow rush", 2000, BOTH, (p) => {
  for (const tq of p.stars("turquoise")) {
    for (const rb of p.stars("rainbow")) {
      if (rb.spawnMs < tq.spawnMs + 300 || rb.endMs > tq.endMs - 2000) continue;
      mash(p, tq, 8, tq.spawnMs + 300, 90);
      p.catchStar(rb, earliest(p, rb.spawnMs + Math.floor(rb.lifeMs / 3)));
      mash(p, tq, 12, p.at, 90);
      return;
    }
  }
  throw new Unfit("no rainbow inside a turquoise star's flight");
});

function underTurquoise(p: Played, kind: Star["kind"]) {
  for (const tq of p.stars("turquoise")) {
    for (const o of p.stars(kind)) {
      const from = Math.max(tq.spawnMs, o.spawnMs) + 60;
      const to = Math.min(tq.endMs, o.endMs) - 60;
      for (let t = Math.max(from, earliest(p, 0)); t < to; t += 10) {
        const a = posAt(tq, t);
        const b = posAt(o, t);
        const x = Math.floor((a.x * 7 + b.x * 3) / 10);
        const y = Math.floor((a.y * 7 + b.y * 3) / 10);
        if (!inField(p.field, x, y) || hitAt(p.round, tq, t, x, y).hit < 0 || hitAt(p.round, o, t, x, y).hit < 0) continue;
        if (d2At(tq, t, x, y) >= d2At(o, t, x, y)) continue;
        const others = p.round.stars.some((s) => s !== tq && s !== o && s.spawnMs <= t && t < s.endMs && hitAt(p.round, s, t, x, y).near >= 0);
        if (others) continue;
        const ev = p.press(t, x, y);
        if (ev.type !== "catch" || ev.star !== o.index) throw new Unfit("the turquoise star took the tap");
        return;
      }
    }
  }
  throw new Unfit("no overlap with a turquoise star");
}

add("a common star under a tap nearer the turquoise star wins", 2100, BOTH, (p) => underTurquoise(p, "star"));

export function buildCases(): Built[] {
  return SCENARIOS.map((s) => {
    const p = s.build.length === 0 ? play(s.from, s.field) : findSeed(s.from, s.field, s.build);
    if (s.build.length === 0) s.build(p);
    return { name: s.name, seed: p.seed, field: s.field, taps: [...p.taps] };
  });
}
