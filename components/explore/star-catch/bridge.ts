import type { ExploreScene } from "@/components/explore/explore-scene";
import { KIND, KIND_OF, starIn, type StarIn } from "@/components/explore/star-catch-fx";
import { FIELDS } from "@/lib/star-catch/field";
import { starX, starY } from "@/lib/star-catch/path";
import type { Round, SimEvent } from "@/lib/star-catch/round";
import { KINDS, multiplier, RULES, type StarKind } from "@/lib/star-catch/rules";
import type { StarCatchFrame, StarCatchStore } from "@/lib/star-catch/store";
import { fieldToView, reachF, starPosF, type ViewRect } from "@/lib/star-catch/view";

import { COPY } from "./copy";

export const CHARGE_FULL = 7000;
export const TAP_MS = 600;
export const MASH_MS = 420;
export const WORD_MS = 1200;
export const WORD_SLOTS = 2;
export const TAP_SLOTS = 6;
const CUE_LEAD_MS = Math.max(...KINDS.map((k) => RULES.kinds[k].cueMs));

export type CalloutPool = {
  taps: (HTMLElement | null)[];
  words: (HTMLElement | null)[];
  timeBar: HTMLElement | null;
  rush: HTMLElement | null;
  rushBar: HTMLElement | null;
  hud: HTMLElement | null;
  live: HTMLElement | null;
  mash: HTMLElement | null;
  count: HTMLElement | null;
  put(key: Single): (el: HTMLElement | null) => void;
  putAt(key: "taps" | "words", i: number): (el: HTMLElement | null) => void;
};

type Single = "timeBar" | "rush" | "rushBar" | "hud" | "live" | "mash" | "count";

export function createPool(): CalloutPool {
  const refs = new Map<string, (el: HTMLElement | null) => void>();
  const pool: CalloutPool = {
    taps: [],
    words: [],
    timeBar: null,
    rush: null,
    rushBar: null,
    hud: null,
    live: null,
    mash: null,
    count: null,
    put(key) {
      let fn = refs.get(key);
      if (!fn) {
        fn = (el) => {
          pool[key] = el;
        };
        refs.set(key, fn);
      }
      return fn;
    },
    putAt(key, i) {
      const id = `${key}:${i}`;
      let fn = refs.get(id);
      if (!fn) {
        fn = (el) => {
          pool[key][i] = el;
        };
        refs.set(id, fn);
      }
      return fn;
    },
  };
  return pool;
}

export type TapRecord = {
  x: number;
  y: number;
  at: number;
  stamp: number;
  event: SimEvent | null;
};

export type BridgeDeps = {
  store: StarCatchStore;
  scene: () => ExploreScene | null;
  rect: () => ViewRect | null;
  pool: CalloutPool;
  reducedMotion: boolean;
  now: () => number;
  onTap?: (record: TapRecord) => void;
};

export type Bridge = ReturnType<typeof createBridge>;

type Word = { el: HTMLElement; at: number; x: number; y: number };


export function clampTo(rect: ViewRect, x: number, y: number, padX: number, padY: number) {
  return {
    x: Math.min(rect.ox + rect.width - padX, Math.max(rect.ox + padX, x)),
    y: Math.min(rect.oy + rect.height - padY, Math.max(rect.oy + padY, y)),
  };
}

export function liveStars(round: Round, rect: ViewRect, t: number): StarIn[] {
  const out: StarIn[] = [];
  for (const s of round.stars) {
    if (s.spawnMs > t) break;
    if (round.caught[s.index] || t >= s.endMs) continue;
    out.push(starIn(rect, s, t - s.spawnMs));
  }
  return out;
}

export function stepCallout(before: number, after: number): string | null {
  const m0 = multiplier(RULES, before);
  const m1 = multiplier(RULES, after);
  if (m1 <= m0) return null;
  return m1 >= RULES.combo.steps.length + 1 ? COPY.call.comboTop : COPY.call.combo(m1);
}

export function createBridge(deps: BridgeDeps) {
  const { pool } = deps;
  let drawn: StarIn[] = [];
  let lastT = -1;
  let lastAt = 0;
  let t0 = 0;
  let round: Round | null = null;
  let charge = 0;
  let nextTap = 0;
  const words: Word[] = [];
  const near = new Set<number>();
  const mashed = new Map<number, number>();
  const said = new Set<string>();
  let comboBefore = 0;
  let ended = false;
  let stilled = true;

  const announce = (text: string) => {
    if (pool.live) pool.live.textContent = text;
  };

  const play = (el: HTMLElement, kind: "tap" | "word" | "mash", gold: boolean) => {
    const ms = kind === "tap" ? TAP_MS : kind === "mash" ? MASH_MS : WORD_MS;
    el.dataset.gold = gold ? "1" : "0";
    el.style.opacity = "1";
    if (typeof el.animate !== "function") return;
    el.getAnimations?.().forEach((a) => a.cancel());
    const at = "translate(-50%, -50%)";
    const frames: Keyframe[] = deps.reducedMotion
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }]
      : kind === "mash"
        ? [
            { opacity: 0, transform: `${at} scale(1.15)` },
            { opacity: 1, transform: `${at} scale(1.15)`, offset: 0.1 },
            { opacity: 1, transform: `${at} translateY(-12px) scale(1)`, offset: 0.5 },
            { opacity: 0, transform: `${at} translateY(-20px)` },
          ]
        : kind === "tap"
        ? [
            { opacity: 0, transform: `${at} scale(1.25)` },
            { opacity: 1, transform: `${at} scale(1.25)`, offset: 0.08 },
            { opacity: 1, transform: `${at} translateY(-14px) scale(1)`, offset: 0.2 },
            { opacity: 1, transform: `${at} translateY(-30px)`, offset: 0.6 },
            { opacity: 0, transform: `${at} translateY(-36px)` },
          ]
        : [
            { opacity: 0, transform: `${at} scale(0.9)` },
            { opacity: 1, transform: `${at} scale(1)`, offset: 0.12 },
            { opacity: 1, transform: `${at} translateY(-10px)`, offset: 0.8 },
            { opacity: 0, transform: `${at} translateY(-16px)` },
          ];
    el.animate(frames, { duration: ms, easing: "ease-out", fill: "forwards" });
  };

  const tapCallout = (x: number, y: number, text: string, gold: boolean) => {
    const el = pool.taps[nextTap % TAP_SLOTS];
    nextTap += 1;
    if (!el) return;
    const rect = deps.rect();
    const at = rect ? clampTo(rect, x, y, 24, 48) : { x, y };
    el.textContent = text;
    el.style.left = `${at.x}px`;
    el.style.top = `${at.y}px`;
    play(el, "tap", gold);
  };

  const mashCallout = (x: number, y: number, text: string) => {
    const el = pool.mash;
    if (!el) return;
    const rect = deps.rect();
    const at = rect ? clampTo(rect, x, y - 26, 20, 40) : { x, y };
    el.textContent = text;
    el.style.left = `${at.x}px`;
    el.style.top = `${at.y}px`;
    play(el, "mash", false);
  };

  const hideCount = () => {
    if (pool.count) pool.count.style.opacity = "0";
  };

  const showCount = (r: Round, stars: StarIn[]) => {
    const el = pool.count;
    if (!el) return;
    const rect = deps.rect();
    const s = stars.find((x) => x.kind === KIND_OF.turquoise && r.hits[x.id] > 0);
    if (!s || !rect) return hideCount();
    const at = clampTo(rect, s.x, s.y + (KIND[KIND_OF.turquoise].size + 16) * (s.scale ?? 1), 24, 16);
    const text = COPY.call.turquoiseCount(r.hits[s.id], RULES.kinds.turquoise.hits);
    if (el.textContent !== text) el.textContent = text;
    el.style.left = `${at.x}px`;
    el.style.top = `${at.y}px`;
    el.style.opacity = "1";
  };

  const wordCallout = (x: number, y: number, text: string) => {
    const rect = deps.rect();
    const now = deps.now();
    const live = words.filter((w) => now - w.at < WORD_MS);
    const at = rect ? clampTo(rect, x, y, 90, 36) : { x, y };
    let el: HTMLElement | null = live.find((w) => Math.abs(w.x - at.x) < 60 && Math.abs(w.y - at.y) < 30)?.el ?? null;
    for (let i = 0; i < WORD_SLOTS && !el; i += 1) {
      const cand = pool.words[i];
      if (cand && !live.some((w) => w.el === cand)) {
        el = cand;
        break;
      }
    }
    if (!el) {
      const oldest = live.sort((a, b) => a.at - b.at)[0];
      el = oldest?.el ?? pool.words[0] ?? null;
    }
    if (!el) return;
    for (let i = words.length - 1; i >= 0; i -= 1) if (words[i]!.el === el || now - words[i]!.at >= WORD_MS) words.splice(i, 1);
    words.push({ el, at: now, x: at.x, y: at.y });
    el.textContent = text;
    el.style.left = `${at.x}px`;
    el.style.top = `${at.y}px`;
    play(el, "word", false);
  };

  const starView = (index: number, t: number) => {
    const rect = deps.rect();
    const star = round?.stars[index];
    if (!rect || !star) return null;
    const p = starPosF(star, Math.max(0, Math.min(star.lifeMs, t - star.spawnMs)));
    return fieldToView(rect, p.x, p.y);
  };

  const onCatch = (ev: Extract<SimEvent, { type: "catch" }>, x: number, y: number) => {
    const scene = deps.scene();
    const at = starView(ev.star, ev.t) ?? { x, y };
    const full = ev.hits >= RULES.kinds[ev.kind].hits;
    if (full) {
      scene?.fx.catchAt(at.x, at.y, KIND_OF[ev.kind]);
      scene?.fx.absorb(ev.star);
    } else scene?.fx.nudge(ev.star, x, y);
    if (ev.kind === "turquoise") {
      const sum = (mashed.get(ev.star) ?? 0) + ev.points;
      mashed.set(ev.star, sum);
      if (full) {
        hideCount();
        wordCallout(at.x, at.y, COPY.call.turquoise(sum));
        announce(COPY.live.turquoise(sum));
      } else mashCallout(x, y, COPY.call.turquoiseTap(ev.points));
    } else if (ev.kind === "star") tapCallout(x, y, COPY.call.catch(ev.points), false);
    else if (ev.kind === "gold") wordCallout(at.x, at.y, COPY.call.gold(ev.points));
    else {
      wordCallout(at.x, at.y, COPY.call.rainbow(ev.points));
      announce(COPY.live.rush);
    }
    const step = stepCallout(comboBefore, ev.combo);
    if (step) wordCallout(at.x, at.y - 34, step);
    comboBefore = ev.combo;
  };

  const tap = (clientX: number, clientY: number, stamp: number): SimEvent | null => {
    if (!deps.rect()) return null;
    const ev = deps.store.pointerDown(clientX, clientY, stamp);
    deps.onTap?.({ x: clientX, y: clientY, at: deps.now(), stamp, event: ev });
    if (!ev) return null;
    const scene = deps.scene();
    if (ev.type === "catch") onCatch(ev, clientX, clientY);
    else if (ev.type === "near") {
      near.add(ev.star);
      const at = starView(ev.star, ev.t) ?? { x: clientX, y: clientY };
      wordCallout(at.x, at.y, COPY.call.near);
    } else if (ev.type === "empty") {
      scene?.fx.miss(clientX, clientY);
      comboBefore = ev.combo;
    }
    return ev;
  };

  const onEscape = (ev: Extract<SimEvent, { type: "escape" }>) => {
    if (ended || round?.ended) return;
    if (ev.kind === "turquoise") return announce(COPY.live.turquoiseAway(round?.hits[ev.star] ?? 0));
    if (ev.kind !== "rainbow") return;
    deps.scene()?.sheep.setState("sulk");
    announce(COPY.live.away);
    if (near.has(ev.star)) return;
    const star = round?.stars[ev.star];
    const rect = deps.rect();
    if (!star || !rect) return;
    const p = fieldToView(rect, star.x2, star.y2);
    wordCallout(p.x, p.y, COPY.call.away);
  };

  const cued = new Set<number>();
  const showCue = (r: Round, rect: ViewRect, t: number) => {
    const { w, h } = FIELDS[rect.field];
    for (const due of r.stars) {
      if (due.spawnMs - CUE_LEAD_MS > t) break;
      const lead = RULES.kinds[due.kind].cueMs;
      if (lead === 0 || t < due.spawnMs - lead || t >= due.spawnMs || cued.has(due.index)) continue;
      cued.add(due.index);
      const p = fieldToView(rect, Math.min(w, Math.max(0, due.x0)), Math.min(h, Math.max(0, due.y0)));
      deps.scene()?.fx.cue(p.x, p.y, KIND_OF[due.kind]);
    }
  };

  const bars = (r: Round, t: number) => {
    const left = Math.max(0, RULES.durationMs - t) / RULES.durationMs;
    if (pool.timeBar) pool.timeBar.style.transform = `scaleX(${left})`;
    const rush = r.rushUntil > t && !r.ended;
    if (pool.rush) pool.rush.style.display = rush ? "flex" : "none";
    if (pool.rushBar && rush) pool.rushBar.style.transform = `scaleX(${Math.max(0, (r.rushUntil - t) / RULES.rush.ms)})`;
    if (pool.hud) pool.hud.dataset.rush = rush ? "1" : "0";
  };

  const look = (stars: StarIn[]) => {
    const scene = deps.scene();
    if (!scene) return;
    if (stars.length === 0) return scene.sheepLook(null);
    const a = scene.sheepAnchor();
    let best = stars[0]!;
    let bd = Infinity;
    for (const s of stars) {
      const d = (s.x - a.x) ** 2 + (s.y - a.y) ** 2;
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    scene.sheepLook({ x: best.x, y: best.y });
  };

  const end = (counts: Readonly<Record<StarKind, number>>) => {
    if (ended) return;
    ended = true;
    hideCount();
    const scene = deps.scene();
    scene?.fx.finish(counts);
    scene?.fx.setStars([]);
    scene?.sheep.setState("cheer");
    scene?.sheepLook(null);
    if (pool.rush) pool.rush.style.display = "none";
    announce(COPY.live.time);
  };

  const onFrame = (f: StarCatchFrame) => {
    const scene = deps.scene();
    const rect = deps.rect();
    const now = deps.now();
    const dt = lastAt ? Math.min(0.1, (now - lastAt) / 1000) : 0;
    lastAt = now;
    if (round !== f.round) {
      round = f.round;
      near.clear();
      mashed.clear();
      said.clear();
      cued.clear();
      comboBefore = 0;
      ended = false;
      charge = 0;
    }
    stilled = false;
    t0 = now - f.t;
    for (const ev of f.events) if (ev.type === "escape") onEscape(ev);
    for (const cue of f.cues) {
      if (cue.type === "beat") {
        scene?.fx.beat(1);
        if (cue.beat === 0) announce(COPY.live.starting);
      } else if (cue.type === "go") scene?.fx.go();
      else if (cue.type === "count") scene?.fx.beat(cue.secondsLeft === 1 ? 1.4 : 1);
      else if (cue.type === "end") end({ ...f.round.caughtBy });
    }
    const playing = !f.round.ended && !ended && f.t >= 0;
    if (playing && f.t >= 30000 && !said.has("half")) {
      said.add("half");
      announce(COPY.live.half(f.round.catchScore));
    }
    if (playing && f.t >= 50000 && !said.has("ten")) {
      said.add("ten");
      announce(COPY.live.ten);
    }
    const stars = playing && rect ? liveStars(f.round, rect, f.t) : [];
    scene?.fx.setStars(stars);
    drawn = stars;
    if (playing) showCount(f.round, stars);
    else hideCount();
    lastT = f.t;
    if (rect) showCue(f.round, rect, playing ? f.t : -Infinity);
    bars(f.round, Math.max(0, f.t));
    if (playing) look(stars);
    const target = Math.min(1, f.round.catchScore / CHARGE_FULL);
    charge = deps.reducedMotion ? target : charge + (target - charge) * Math.min(1, dt * 3);
    scene?.sheep.setCharge(charge);
  };

  return {
    frame(): void {
      const f = deps.store.frame();
      if (f) onFrame(f);
      else if (!stilled) {
        stilled = true;
        drawn = [];
        hideCount();
      }
    },
    tap,
    end,
    say: announce,
    drawn: () => ({ t: lastT, stars: drawn.map((s) => ({ id: s.id, kind: round?.stars[s.id]?.kind ?? "star", x: s.x, y: s.y })) }),
    clear(): void {
      const scene = deps.scene();
      scene?.fx.setStars([]);
      scene?.sheep.setCharge(0);
      scene?.sheepLook(null);
      hideCount();
      drawn = [];
      round = null;
      ended = false;
      charge = 0;
      lastAt = 0;
      stilled = true;
    },
    stars(lead = 0): { id: number; kind: string; x: number; y: number; vx: number; vy: number; end: number; r: number }[] {
      const rect = deps.rect();
      if (!round || !rect || ended) return [];
      const t = deps.now() - t0 + lead;
      return liveStars(round, rect, t).map((s) => ({
        id: s.id,
        kind: round!.stars[s.id]!.kind,
        x: s.x,
        y: s.y,
        vx: s.vx,
        vy: s.vy,
        end: round!.stars[s.id]!.endMs - t,
        r: reachF(round!.stars[s.id]!.radius, rect.field, (s.y - rect.oy) / rect.s) * rect.s,
      }));
    },
    simAt(index: number, t: number): { x: number; y: number } | null {
      const rect = deps.rect();
      const star = round?.stars[index];
      if (!rect || !star) return null;
      const e = t - star.spawnMs;
      if (e < 0 || e > star.lifeMs) return null;
      return fieldToView(rect, starX(star, e), starY(star, e));
    },
    time: () => (round ? deps.now() - t0 : null),
    lastFrameT: () => lastT,
    radius(kind: StarKind, clientY?: number): number {
      const rect = deps.rect();
      if (!rect) return 0;
      const top = RULES.kinds[kind].radius[rect.field];
      return clientY === undefined ? top * rect.s : reachF(top, rect.field, (clientY - rect.oy) / rect.s) * rect.s;
    },
    field: () => {
      const rect = deps.rect();
      return rect ? { ...rect, w: FIELDS[rect.field].w, h: FIELDS[rect.field].h } : null;
    },
  };
}
