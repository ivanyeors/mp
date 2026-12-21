import * as THREE from "three";

import type { Star } from "@/lib/star-catch/schedule";
import type { StarKind } from "@/lib/star-catch/rules";
import { depthF, settingF, starMotionF, fieldToView, type ViewRect } from "@/lib/star-catch/view";

export type Kind = 0 | 1 | 2 | 3;

export interface StarIn {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax?: number;
  ay?: number;
  age: number;
  alpha?: number;
  scale?: number;
}

export interface StarFxStats {
  quality: 0 | 1 | 2;
  stars: number;
  trails: number;
  well: boolean;
  bursts: boolean;
  warp: number;
  power: number;
  flying: number;
  lead: [number, number] | null;
  hole: boolean;
  sparks: number;
  rings: number;
  cues: number;
}

export interface StarFx {
  front: THREE.Group;
  over: THREE.Group;
  sky: { uWell: THREE.IUniform<THREE.Vector3>; uWarp: THREE.IUniform<number> };
  glow: { value: number; tint: [number, number, number]; kick: number };
  resize(cssWidth: number, cssHeight: number): void;
  setAnchor(x: number, y: number, woolR: number, ndcZ?: number, holeZ?: number): void;
  setNight(n: number): void;
  setStars(list: readonly StarIn[]): void;
  catchAt(x: number, y: number, kind: Kind): void;
  nudge(id: number, x: number, y: number): void;
  miss(x: number, y: number): void;
  absorb(id: number): number;
  beat(strength?: number): void;
  go(): void;
  finish(counts: Readonly<Record<StarKind, number>>): void;
  cue(x: number, y: number, kind?: Kind): void;
  clear(): void;
  active(): boolean;
  update(dt: number, t: number): void;
  setQuality(q: 0 | 1 | 2): void;
  stats(): StarFxStats;
  dispose(): void;
}

export const RAMP = ["#ff5d73", "#ff9f45", "#ffe45c", "#6fe28a", "#4fc3ff", "#8f7bff", "#d47bff"] as const;
export const KIND_OF: Record<StarKind, Kind> = { star: 0, gold: 1, rainbow: 2, turquoise: 3 };
export const TURQUOISE = "#29ebd9";

export function starIn(rect: ViewRect, star: Star, eMs: number): StarIn {
  const m = starMotionF(star, eMs);
  const p = fieldToView(rect, m.x, m.y);
  const s = rect.s;
  const kind = KIND_OF[star.kind];
  const depth = depthF(rect.field, m.y);
  return {
    id: star.index,
    kind,
    x: p.x,
    y: p.y,
    vx: m.vx * s * 1000,
    vy: m.vy * s * 1000,
    ax: m.ax * s * 1e6,
    ay: m.ay * s * 1e6,
    age: eMs / 1000,
    alpha: (0.4 + 0.6 * depth) * settingF(rect.field, m.y),
    scale: depth,
  };
}

export const SPIRAL_B = 5;
export const SKY_REACH = 0.22;
export const HIT_STOP = 0.06;
export const MAX_FLYING = 6;
export const POOL = 128;
export const MOTES = 10;
export const HOLE = MOTES;
export const TRANSIENT = POOL - MOTES - 1;
export const HOLE_R = [0.2, 0.32, 0.49, 0.44] as const;
export const HOLE_RIM = 1.3;
const HOLE_SIZE = 0.56 * 1.7;

export function holeWindow(kind: Kind, now: number, land: number): { start: number; until: number } {
  if (kind === 0) return { start: Math.max(now, land - 0.12), until: land + 0.1 };
  if (kind === 1) return { start: Math.max(now, land - 0.3), until: land + 0.15 };
  if (kind === 3) return { start: Math.max(now, land - 0.45), until: land + 0.2 };
  return { start: now, until: land + 0.18 };
}

export function woolAnchor(back: { x: number; y: number }, faceTop: { x: number; y: number }, woolR: number): { x: number; y: number } {
  return { x: back.x, y: Math.min(back.y, faceTop.y - HOLE_R[0] * HOLE_RIM * woolR) };
}

export function spiralAt(
  a: { r0: number; th0: number; turn: number },
  g: number,
  anchor: { x: number; y: number },
  orbit: number,
  out: { x: number; y: number } = { x: 0, y: 0 },
): { x: number; y: number } {
  const th = a.th0 + a.turn * g;
  const e = Math.exp(-SPIRAL_B * g);
  const r = (1 - g) * (a.r0 * e + orbit * (1 - e));
  out.x = anchor.x + r * Math.cos(th);
  out.y = anchor.y + r * Math.sin(th);
  return out;
}

export function turnDir(dx: number, dy: number, vx: number, vy: number, woolR: number): 1 | -1 {
  if (Math.abs(dx) > woolR) return dx < 0 ? 1 : -1;
  return dx * vy - dy * vx >= 0 ? 1 : -1;
}

export type QualityState = { quality: 0 | 1 | 2; ceiling: 0 | 1 | 2; avgMs: number; slow: number; fast: number };

export function qualityStep(s: QualityState, dt: number): boolean {
  s.avgMs += (dt * 1000 - s.avgMs) * 0.1;
  s.slow = s.avgMs > 36 ? s.slow + 1 : 0;
  s.fast = s.avgMs < 20 ? s.fast + 1 : 0;
  if (s.slow >= 45 && s.quality > 0) {
    s.quality = (s.quality - 1) as 0 | 1;
    s.slow = 0;
    return true;
  }
  if (s.fast >= 120 && s.quality < s.ceiling) {
    s.quality = (s.quality + 1) as 1 | 2;
    s.fast = 0;
    return true;
  }
  return false;
}

export function burstRing(size: number = TRANSIENT, first: number = HOLE + 1) {
  let cursor = 0;
  return {
    next() {
      const slot = first + cursor;
      cursor = (cursor + 1) % size;
      return slot;
    },
  };
}

export const ROUND_IN_MS = 1400;
export const ROUND_OUT_MS = 1800;
export const ROUND_STILL_MS = 300;

export function roundEase(from: number, to: number, elapsedMs: number, durationMs: number): number {
  const k = Math.min(1, Math.max(0, elapsedMs / durationMs));
  return from + (to - from) * k * k * (3 - 2 * k);
}
const STAR_VERT = `
attribute vec4 aA, aB;
attribute vec2 aC;
uniform vec2 uView;
uniform float uTime, uMotion;
varying vec2 vUv;
varying vec4 vK, vCs;
varying float vAn;
void main() {
  float kind = aB.x;
  float n = kind > 0.5 && kind < 1.5 ? 5.0 : 4.0;
  float m = kind < 0.5 ? 3.1 : kind < 1.5 ? 3.0 : kind < 2.5 ? 3.5 : 4.2;
  vAn = 3.14159265 / n;
  vCs = vec4(cos(vAn), sin(vAn), cos(3.14159265 / m), sin(3.14159265 / m));
  float pulse = 1.0 + uMotion * 0.08 * sin(uTime * (6.0 + 4.0 * aC.x) + aC.x * 40.0);
  vec2 q = position.xy * 2.3;
  vec2 d = vec2(cos(aB.w), sin(aB.w));
  vec2 t = vec2(-d.y, d.x);
  vec2 l = q * aA.z * pulse;
  l = d * dot(l, d) * aB.z + t * dot(l, t) / sqrt(aB.z);
  vec2 p = aA.xy + l;
  float c = cos(aA.w), s = sin(aA.w);
  vUv = mat2(c, -s, s, c) * vec2(q.x, -q.y);
  vK = vec4(kind, aB.y, aC.y, aC.x);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

const STAR_FRAG = `
precision highp float;
varying vec2 vUv;
varying vec4 vK, vCs;
varying float vAn;
uniform float uTime, uMotion;
float sdStar(vec2 p, float r) {
  float bn = mod(atan(p.x, p.y), 2.0 * vAn) - vAn;
  p = length(p) * vec2(cos(bn), abs(sin(bn)));
  p -= r * vCs.xy;
  p += vCs.zw * clamp(-dot(p, vCs.zw), 0.0, r * vCs.y / vCs.w);
  return length(p) * sign(p.x);
}
vec3 hue(float h) { return 0.56 + 0.44 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67))); }
void main() {
  float kind = vK.x, seed = vK.w;
  float r = length(vUv), aa = length(fwidth(vUv)) * 0.9, t = uTime * uMotion, body;
  vec3 col;
  if (kind < 0.5) {
    float d = sdStar(vUv, 1.0) - 0.05;
    body = 1.0 - smoothstep(-aa, aa, d);
    float tw = 0.85 + 0.15 * sin(t * 7.0 + seed * 40.0);
    vec3 fill = mix(vec3(1.0), vec3(0.75, 0.9, 1.0), smoothstep(-0.34, 0.0, d));
    vec3 halo = vec3(0.44, 0.72, 1.0) * (exp(-r * r * 1.5) * 0.7 + exp(-r * r * 0.5) * 0.14) * tw;
    col = fill * body + halo * (1.0 - body);
  } else if (kind < 1.5) {
    float d = sdStar(vUv, 0.92) - 0.1;
    body = 1.0 - smoothstep(-aa, aa, d);
    vec3 fill = mix(vec3(1.0, 0.97, 0.76), vec3(1.0, 0.79, 0.24), smoothstep(-0.42, -0.1, d));
    fill = mix(fill, vec3(0.96, 0.55, 0.05), smoothstep(-0.11 - aa, -0.11 + aa, d));
    float sweep = mod(t * 1.3 + seed * 3.0, 2.6) - 1.3;
    fill += vec3(1.0, 0.98, 0.85) * (1.0 - smoothstep(0.0, 0.16, abs((vUv.x - vUv.y) * 0.7 - sweep))) * 0.7 * step(d, -0.11);
    vec3 halo = vec3(1.0, 0.7, 0.28) * (exp(-r * r * 1.3) * 0.75 + exp(-r * r * 0.45) * 0.16);
    col = fill * body + halo * (1.0 - body);
  } else if (kind < 2.5) {
    vec2 dg = vec2(vUv.x + vUv.y, vUv.y - vUv.x) * 0.7071;
    float d = min(sdStar(vUv, 1.7), sdStar(dg / 0.6, 1.0) * 0.6) - 0.06;
    body = 1.0 - smoothstep(-aa, aa, d);
    float ang = atan(vUv.y, vUv.x) / 6.2831853;
    vec3 rim = hue(ang + t * 0.9 + seed);
    vec3 fill = mix(vec3(1.0), rim, smoothstep(-0.16, 0.0, d) * 0.6);
    float fl = 0.92 + 0.08 * sin(t * 70.0 + seed * 9.0);
    vec3 halo = hue(ang * 2.0 - t * 1.4 + r * 0.35) * exp(-r * r * 0.7) * 0.85 * fl + vec3(1.0) * exp(-r * r * 2.6) * 0.7;
    col = fill * body + halo * (1.0 - body);
  } else {
    vec3 turq = vec3(0.16, 0.92, 0.85);
    vec2 dg = vec2(vUv.x + vUv.y, vUv.y - vUv.x) * 0.7071;
    float d = min(sdStar(vUv, 1.35), sdStar(dg / 0.5, 1.0) * 0.5) - 0.05;
    body = 1.0 - smoothstep(-aa, aa, d);
    float tw = 0.78 + 0.22 * sin(t * 9.0 + seed * 30.0);
    vec3 fill = mix(vec3(0.9, 1.0, 0.98), turq, smoothstep(-0.3, 0.0, d) * 0.85);
    vec2 g = abs(vUv);
    float glint = (exp(-g.x * 10.0) * exp(-g.y * 0.8) + exp(-g.y * 10.0) * exp(-g.x * 0.8)) * tw;
    vec3 halo = turq * (exp(-r * r * 1.1) * 0.8 + exp(-r * r * 0.3) * 0.22) * tw + vec3(0.75, 1.0, 0.96) * glint * 0.45;
    col = fill * body + halo * (1.0 - body);
  }
  col = mix(col, vec3(1.0) * max(body, exp(-r * r * 0.9)), vK.z);
  float fade = vK.y * (1.0 - smoothstep(0.82, 1.0, max(abs(vUv.x), abs(vUv.y)) / 2.3));
  gl_FragColor = vec4(col * fade, body * fade);
}`;

const TRAIL_VERT = `
attribute vec4 aP, aQ, aR, aS;
uniform vec2 uView, uAnchor;
uniform float uTime, uMotion, uSegs, uUnit, uOrbit;
varying vec4 vT;
varying vec2 vM, vL;
vec2 spiral(float g) {
  float th = aS.y + aS.z * g;
  float e = exp(-5.0 * g);
  return uAnchor + (1.0 - g) * (aS.x * e + uOrbit * (1.0 - e)) * vec2(cos(th), sin(th));
}
void main() {
  float kind = aR.x, size = aR.y, mode = aR.z;
  float u = min(position.x * 16.0, uSegs) / uSegs;
  vec3 k = kind < 0.5 ? vec3(0.30, 30.0, 120.0) : kind < 1.5 ? vec3(0.34, 110.0, 340.0) : kind < 2.5 ? vec3(0.42, 260.0, 520.0) : vec3(1.1, 240.0, 560.0);
  float w = (kind < 0.5 ? 0.42 : kind < 1.5 ? 0.62 : kind < 2.5 ? 1.5 : 1.1) * size * pow(max(1.0 - u, 0.0), 0.6) * min(1.0, 0.3 + u * 10.0);
  float len;
  vec2 c, tn;
  if (mode > 0.5 && mode < 1.5) {
    float g = mix(aS.w, max(aS.w - (kind < 1.5 ? 0.22 : 0.3), 0.0), u);
    c = spiral(g);
    tn = spiral(g + 0.004) - spiral(max(g - 0.004, 0.0));
    w *= aP.z;
    len = aS.x * 0.5;
  } else {
    float sp = max(length(aP.zw), 1.0);
    float tau = u * min(clamp(k.x, k.y * uUnit / sp, k.z * uUnit / sp), aQ.z);
    c = aP.xy - aP.zw * tau + 0.5 * aQ.xy * tau * tau;
    tn = aP.zw - aQ.xy * tau;
    len = sp * tau / max(u, 0.001);
  }
  vec2 n = normalize(vec2(-tn.y, tn.x) + vec2(1e-5));
  if (kind > 1.5 && kind < 2.5) c += n * sin(u * 9.0 - uTime * 8.0 + aR.w * 6.0) * size * 0.16 * u * uMotion;
  if (kind > 2.5) c += n * sin(u * 5.0 - uTime * 2.5 + aR.w * 6.0) * size * 0.22 * u * u * uMotion;
  vec2 p = c + n * position.y * w;
  vT = vec4(u, position.y, kind, aQ.w);
  vM = vec2(mode, aR.w);
  vL = vec2(u * len, position.y * w);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

const TRAIL_FRAG = `
precision highp float;
varying vec4 vT;
varying vec2 vM, vL;
uniform vec3 uRamp[7];
uniform float uTime, uMotion;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float dust(vec2 px, float cell, float keep, float tick) {
  vec2 g = px / cell;
  vec2 f = abs(fract(g) - 0.5);
  float on = step(keep, hash(floor(g) + floor(uTime * uMotion * tick) * 0.37 + vM.y));
  return on * clamp(1.0 - (f.x + f.y) * 2.6, 0.0, 1.0);
}
void main() {
  float u = vT.x, v = vT.y, kind = vT.z, alpha = vT.w;
  float tail = max(1.0 - u, 0.0), soft = max(1.0 - v * v, 0.0), a, solid = 0.0;
  vec3 col;
  if (kind < 0.5) {
    col = mix(vec3(1.0), vec3(0.56, 0.82, 1.0), sqrt(u));
    a = pow(tail, 1.5) * soft * soft * 0.85;
  } else if (kind < 1.5) {
    col = mix(vec3(1.0, 0.95, 0.69), mix(vec3(1.0, 0.79, 0.24), vec3(1.0, 0.54, 0.24), smoothstep(0.35, 1.0, u)), smoothstep(0.0, 0.3, u));
    a = pow(tail, 1.2) * soft * 0.9;
    float d = dust(vL, 7.0, 0.72, 9.0);
    col += vec3(1.0, 0.96, 0.8) * d * 1.6;
    a += d * tail * 0.9;
  } else if (kind > 2.5) {
    col = mix(vec3(0.88, 1.0, 0.98), vec3(0.16, 0.92, 0.85), smoothstep(0.0, 0.3, u));
    col = mix(col, vec3(0.12, 0.62, 0.8), smoothstep(0.55, 1.0, u));
    a = pow(tail, 1.7) * soft * soft * 0.5;
    float d = dust(vL, 7.0, 0.62, 6.0) + dust(vL + vec2(3.5, 1.5), 12.0, 0.78, 3.0) * 0.8;
    col += vec3(0.85, 1.0, 0.97) * d * 1.8;
    a += d * pow(tail, 0.75) * 0.95;
  } else {
    float band = 1.0 - smoothstep(0.62, 0.7, abs(v));
    float b = clamp(v / 0.66 * 0.5 + 0.5, 0.0, 0.999) * 7.0;
    float e = fwidth(b);
    int i = int(floor(b));
    int j = i < 6 ? i + 1 : 6;
    col = mix(uRamp[i], uRamp[j], smoothstep(1.0 - e, 1.0, fract(b)));
    col = mix(col, vec3(1.0), (1.0 - smoothstep(0.0, 0.1, u)) * 0.8 + 0.05);
    vec2 cg = vL / 6.0;
    vec2 cf = abs(fract(cg) - 0.5);
    float th = smoothstep(0.45, 1.0, u) * (1.1 + 0.3 * hash(floor(cg) + vM.y));
    float crumble = smoothstep(th - 0.12, th, 1.0 - cf.x - cf.y + 0.12 * step(th, 0.001));
    float bandA = band * pow(tail, 0.7) * crumble;
    float glowA = (1.0 - band) * (1.0 - smoothstep(0.66, 1.0, abs(v))) * pow(tail, 1.4) * 0.55;
    col += vec3(1.0) * dust(vL, 9.0, 0.9, 12.0) * band;
    a = bandA + glowA;
    solid = 0.85 * bandA / max(a, 0.001);
  }
  if (vM.x > 1.5) {
    col = mix(vec3(0.55, 0.53, 0.75), col, alpha * alpha);
    solid *= alpha;
  }
  a *= alpha;
  gl_FragColor = vec4(col * a, a * solid);
}`;

const BURST_VERT = `
attribute vec4 aO;
attribute vec4 aT;
attribute vec4 aC;
uniform vec2 uView, uAnchor;
uniform float uTime, uMotion, uHoleZ;
varying vec2 vUv;
varying vec4 vC;
varying vec4 vK;
void main() {
  float type = aT.w, life = aT.y;
  float z = -0.999;
  float age = uTime - aT.x;
  if (type > 2.5 && type < 3.5) age = mod(uTime + aC.w * life, life);
  float k = age / life;
  vec2 c = aO.xy;
  float h = aT.z;
  if (type > 0.5 && type < 1.5) {
    c += aO.zw * (1.0 - exp(-3.0 * age)) / 3.0 + vec2(0.0, 150.0) * age * age;
    h *= 1.0 - k * k;
  } else if (type > 1.5 && type < 2.5) {
    c = uAnchor;
    h *= 1.7;
    z = uHoleZ;
  } else if (type > 4.5) {
    h *= mix(1.0, 0.35 + 0.65 * sqrt(clamp(k, 0.0, 1.0)), uMotion);
  } else if (type > 2.5 && type < 3.5) {
    c = uAnchor + aO.xy + aO.zw * age + vec2(sin(uTime * 0.7 + aC.w * 20.0) * 4.0, 0.0);
  }
  if (k < 0.0 || k > 1.0) h = 0.0;
  vec2 p = c + position.xy * h;
  vUv = position.xy;
  vC = aC;
  vK = vec4(k, type, age, life);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, z, 1.0);
}`;

const BURST_FRAG = `
precision highp float;
varying vec2 vUv;
varying vec4 vC;
varying vec4 vK;
uniform float uTime, uNight, uMotion;
vec3 hue(float h) { return 0.56 + 0.44 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67))); }

void main() {
  float r = length(vUv), k = clamp(vK.x, 0.0, 1.0), type = vK.y;
  vec3 col = vec3(0.0);
  float a = 0.0;
  if (type < 0.5) {
    float rr = 0.93 * mix(1.0, 1.0 - pow(1.0 - k, 3.0), uMotion);
    float th = mix(0.09, 0.02, k);
    float band = 1.0 - smoothstep(th * 0.35, th, abs(r - rr));
    col = vC.rgb * (band + exp(-abs(r - rr) * 9.0) * 0.25 * step(r, rr)) * pow(1.0 - k, 1.5) * smoothstep(0.05, 0.4, rr);
  } else if (type < 1.5 || (type > 2.5 && type < 3.5)) {
    float c = cos(vC.w * 6.28), s = sin(vC.w * 6.28);
    vec2 q = abs(mat2(c, -s, s, c) * vUv);
    float g = max(0.0, 1.0 - (sqrt(q.x) + sqrt(q.y)));
    float sn = sin(3.14159265 * k);
    float fade = type < 1.5 ? 1.0 - k : sn * sn * 0.4 * uNight;
    col = vC.rgb * (g * g * 5.0 + exp(-r * r * 9.0) * 0.6) * fade;
  } else if (type < 2.5) {
    float o = clamp(vK.z / min(0.12, vK.w * 0.35), 0.0, 1.0) - 1.0;
    float open = 1.0 + 2.7 * o * o * o + 1.7 * o * o;
    open *= 1.0 - smoothstep(vK.w - min(0.18, vK.w * 0.4), vK.w, vK.z);
    float R = 0.56 * open;
    float aa = fwidth(r) * 1.2;
    a = (1.0 - smoothstep(R - aa, R + aa, r)) * 0.95;
    float ang = atan(vUv.y, vUv.x);
    float beam = 0.6 + 0.4 * cos(ang - uTime * 3.0 * uMotion);
    float ring = (1.0 - smoothstep(0.0, 0.075, abs(r - R * 1.13))) * beam;
    float glow = exp(-max(r - R, 0.0) * 7.0) * 0.4 * step(R, r);
    col = vec3(0.02, 0.02, 0.07) * a + (mix(vec3(1.0), vC.rgb, 0.45) * ring + vC.rgb * glow) * open;
  } else if (type > 4.5) {
    float soft = exp(-r * r * 7.0);
    vec3 tint = mix(vec3(1.0), hue(vC.w + k * 0.8), 0.35);
    float c = cos(k * 2.5 + vC.w * 6.28), s = sin(k * 2.5 + vC.w * 6.28);
    vec2 q = abs(mat2(c, -s, s, c) * vUv);
    float spark = max(0.0, 1.0 - (sqrt(q.x) + sqrt(q.y)) * 1.1);
    float edge = smoothstep(0.0, 0.15, k) * (1.0 - smoothstep(0.8, 1.0, k));
    float tw = 0.75 + 0.25 * sin(k * 31.0 + vC.w * 20.0);
    col = mix(vC.rgb * soft * 0.45, tint * (spark * spark * 3.0 * tw + soft * 0.35) * edge, uMotion);
  } else {
    col = vC.rgb * exp(-r * r * 4.0) * (1.0 - k) * (1.0 - k) * (1.0 - smoothstep(0.8, 1.0, r));
  }
  gl_FragColor = vec4(col, a);
}`;

const WELL_VERT = `
uniform vec2 uView, uAnchor;
uniform float uRad, uDepth;
varying vec2 vUv;
void main() {
  vUv = position.xy;
  vec2 p = uAnchor + position.xy * uRad;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, uDepth, 1.0);
}`;

const WELL_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime, uPower, uSpin, uDir, uStreak, uRainbow;
uniform vec3 uTint;

float hash1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
vec3 hue(float h) { return 0.56 + 0.44 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67))); }

void main() {
  float r = length(vUv);
  if (r > 1.0 || uPower < 0.004) discard;
  float th = atan(vUv.y, vUv.x);
  float lr = log(r + 0.002);
  float reach = 0.35 + 0.45 * min(uPower, 1.4);
  float arms = sin(3.0 * th - 6.0 * lr * uDir - uSpin);
  float swirl = smoothstep(0.5, 0.8, arms) + smoothstep(-0.3, 0.6, arms) * 0.3;
  swirl *= exp(-r / reach * 2.2) * smoothstep(0.03, 0.12, r) * 2.4;
  float lanes = th / 6.2831853 * 44.0;
  float h = hash1(floor(lanes) + 3.0);
  float dash = fract(lr * 0.85 + uTime * (0.9 + h) * uDir + h * 7.0);
  float streak = step(0.6, h) * (1.0 - smoothstep(0.15, 0.5, abs(fract(lanes) - 0.5))) * smoothstep(0.0, 0.2, dash) * (1.0 - smoothstep(0.25, 0.6, dash));
  streak *= (1.0 - smoothstep(reach * 0.7, reach * 1.25, r)) * smoothstep(0.08, 0.22, r) * uStreak;
  vec3 tint = mix(uTint, hue(th / 6.2831853 + lr * 0.35 - uTime * 0.6), uRainbow);
  vec3 col = tint * swirl * 0.8 + mix(tint, vec3(1.0), 0.5) * streak * 0.7;
  float shadow = exp(-r * r / (reach * reach) * 5.0) * 0.6;
  float p = min(uPower, 1.4);
  gl_FragColor = vec4(col * p, shadow * min(p, 1.0));
}`;

export const SKY_WARP_GLSL = `
    vec2 sp = vNdc * vec2(uAspect, 1.0);
    float wk = 0.0;
    if (uWarp != 0.0) {
      vec2 wd = sp - uWell.xy;
      float wr = length(wd) / uWell.z;
      wk = uWarp * exp(-wr * wr * 2.0);
      float ca = cos(wk * 1.5), sa = sin(wk * 1.5);
      sp = uWell.xy + mat2(ca, -sa, sa, ca) * wd * (1.0 + 0.6 * wk);
    }
    vec2 g = sp * 30.0;`;

type Rgb3 = [number, number, number];
const rgb = (h: string): Rgb3 => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

type KindSpec = {
  size: number;
  dur: number;
  turn: number;
  stretch: number;
  peak: number;
  tau: number;
  well: number;
  shock: number;
  shockMs: number;
  sparks: number;
  kick: number;
  ring: string;
  sparkA: string;
  sparkB: string;
  tint: string;
};
export const KIND: readonly [KindSpec, KindSpec, KindSpec, KindSpec] = [
  { size: 18, dur: 0.52, turn: 0.6, stretch: 2.0, peak: 0.6, tau: 0.22, well: 0.45, shock: 70, shockMs: 380, sparks: 6, kick: 0, ring: "#bfe6ff", sparkA: "#ffffff", sparkB: "#9fd8ff", tint: "#7cf3e6" },
  { size: 16, dur: 0.7, turn: 0.9, stretch: 2.4, peak: 1.0, tau: 0.38, well: 0.75, shock: 110, shockMs: 460, sparks: 10, kick: 2, ring: "#ffd45c", sparkA: "#fff3b0", sparkB: "#ffb347", tint: "#ffcf6b" },
  { size: 14, dur: 0.95, turn: 1.25, stretch: 2.4, peak: 1.6, tau: 0.65, well: 1.0, shock: 170, shockMs: 620, sparks: 18, kick: 4, ring: "#ffffff", sparkA: "#ffffff", sparkB: "#d47bff", tint: "#b9a6ff" },
  { size: 21, dur: 1.05, turn: 1.4, stretch: 2.2, peak: 1.8, tau: 0.8, well: 1.1, shock: 190, shockMs: 700, sparks: 22, kick: 5, ring: TURQUOISE, sparkA: "#e6fffb", sparkB: TURQUOISE, tint: TURQUOISE },
];
export const NUDGE_S = 0.09;
const MAX_STARS = 32;
const SEGS = 16;

type Live = {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  age: number;
  alpha: number;
  scale: number;
  seed: number;
  seen: number;
  hitAt: number;
  hitX: number;
  hitY: number;
};
type Ghost = Live & { t0: number; life: number };
type Absorb = {
  kind: Kind;
  t0: number;
  dur: number;
  seed: number;
  landed: boolean;
  at: number;
  still: boolean;
  x0: number;
  y0: number;
  r0: number;
  th0: number;
  turn: number;
  rot0: number;
  pulse: number;
  tau: number;
  scale: number;
};
const smooth = (x0: number, x1: number, v: number) => {
  const u = Math.min(1, Math.max(0, (v - x0) / (x1 - x0)));
  return u * u * (3 - 2 * u);
};

export function createStarFx(deps: { reducedMotion: boolean; onLand?: (kind: Kind) => void }): StarFx {
  const moving = !deps.reducedMotion;
  const onLand = deps.onLand;
  const view = new THREE.Vector2(1, 1);
  const anchor = new THREE.Vector2(0, 0);
  let woolR = 30;
  let motesR = 0;
  let unit = 1;
  let time = 0;
  let night = 0;
  let frameNo = 0;
  let seedState = 0x9e3779b9;
  const rand = () => {
    seedState = (seedState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const q: QualityState = { quality: 2, ceiling: 2, avgMs: 16, slow: 0, fast: 0 };

  const shared = { uView: { value: view }, uAnchor: { value: anchor }, uTime: { value: 0 }, uMotion: { value: moving ? 1 : 0 } };
  const blend = {
    transparent: true,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  } as const;
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const instanced = <N extends string>(base: THREE.BufferGeometry, attrs: readonly (readonly [N, number])[], count: number) => {
    const geo = keep(new THREE.InstancedBufferGeometry());
    geo.index = base.index;
    geo.setAttribute("position", base.getAttribute("position"));
    const out = {} as Record<N, THREE.InstancedBufferAttribute>;
    for (const [name, width] of attrs) {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(count * width), width);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, attr);
      out[name] = attr;
    }
    geo.instanceCount = 0;
    return { geo, attrs: out };
  };
  const quad = keep(new THREE.PlaneGeometry(2, 2));
  const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, depthTest = false) =>
    keep(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...blend, depthTest }));

  const starBuf = instanced(quad, [["aA", 4], ["aB", 4], ["aC", 2]] as const, MAX_STARS);
  const stars = new THREE.Mesh(starBuf.geo, material(STAR_VERT, STAR_FRAG, { ...shared }));

  const strip = keep(new THREE.BufferGeometry());
  {
    const pos = new Float32Array((SEGS + 1) * 2 * 3);
    const idx: number[] = [];
    for (let i = 0; i <= SEGS; i += 1) {
      pos.set([i / SEGS, -1, 0, i / SEGS, 1, 0], i * 6);
      if (i < SEGS) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    strip.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    strip.setIndex(idx);
  }
  const trailBuf = instanced(strip, [["aP", 4], ["aQ", 4], ["aR", 4], ["aS", 4]] as const, MAX_STARS);
  const trailUniforms = {
    ...shared,
    uSegs: { value: SEGS },
    uUnit: { value: 1 },
    uOrbit: { value: 45 },
    uRamp: { value: RAMP.map((h) => new THREE.Vector3(...rgb(h))) },
  };
  const trails = new THREE.Mesh(trailBuf.geo, material(TRAIL_VERT, TRAIL_FRAG, trailUniforms));

  const burstBuf = instanced(quad, [["aO", 4], ["aT", 4], ["aC", 4]] as const, POOL);
  const burstUniforms = { ...shared, uNight: { value: 0 }, uHoleZ: { value: 0 } };
  const bursts = new THREE.Mesh(burstBuf.geo, material(BURST_VERT, BURST_FRAG, burstUniforms, true));
  burstBuf.geo.instanceCount = POOL;

  const wellUniforms = {
    uView: shared.uView,
    uAnchor: shared.uAnchor,
    uTime: shared.uTime,
    uRad: { value: 160 },
    uDepth: { value: 0 },
    uPower: { value: 0 },
    uSpin: { value: 0 },
    uDir: { value: 1 },
    uStreak: { value: 1 },
    uRainbow: { value: 0 },
    uTint: { value: new THREE.Vector3(...rgb("#7cf3e6")) },
  };
  const well = new THREE.Mesh(quad, material(WELL_VERT, WELL_FRAG, wellUniforms, true));
  well.visible = false;

  for (const m of [stars, trails, bursts, well]) m.frustumCulled = false;
  stars.visible = false;
  trails.visible = false;
  bursts.visible = false;
  trails.renderOrder = 20;
  stars.renderOrder = 21;
  bursts.renderOrder = 22;
  well.renderOrder = 19;
  const over = new THREE.Group();
  over.add(trails, stars, bursts);
  const front = new THREE.Group();
  front.add(well);

  const sky = { uWell: { value: new THREE.Vector3(0, -2, 0.5) }, uWarp: { value: 0 } };
  const glow: StarFx["glow"] = { value: 0, tint: [0.49, 0.95, 0.9], kick: 0 };

  const live = new Map<number, Live>();
  const taken = new Map<number, number>();
  const absorbs: Absorb[] = [];
  const ghosts: Ghost[] = [];
  const ringSlots = burstRing();
  let holeStart = -1;
  let holeUntil = -1;
  let holeKind: Kind = 0;
  let pending: { start: number; until: number; kind: Kind } | null = null;
  let exhale = -10;
  let burstDirty = true;
  let burstUntil = -1;
  let done = false;
  let drawing = false;

  const emit = (type: number, x: number, y: number, vx: number, vy: number, life: number, size: number, colour: Rgb3, seed = rand(), delay = 0) => {
    const slot = ringSlots.next();
    burstBuf.attrs.aO.setXYZW(slot, x, y, vx, vy);
    burstBuf.attrs.aT.setXYZW(slot, time + delay, life, size, type);
    burstBuf.attrs.aC.setXYZW(slot, colour[0], colour[1], colour[2], seed);
    burstUntil = Math.max(burstUntil, time + delay + life);
    burstDirty = true;
  };
  const ring = (x: number, y: number, size: number, life: number, hex: string, gain = 1, delay = 0) => {
    const c = rgb(hex);
    emit(0, x, y, 0, 0, life, size, [c[0] * gain, c[1] * gain, c[2] * gain], 0, delay);
  };
  const spray = (x: number, y: number, n: number, speed: number, hexes: readonly string[], size: number, life: number, from = 0, arc = Math.PI * 2) => {
    if (!moving) return;
    const count = q.quality < 2 ? Math.ceil(n / 2) : n;
    for (let i = 0; i < count; i += 1) {
      const a = from + ((i + rand() * 0.8) / count) * arc;
      const v = speed * (0.55 + rand() * 0.6);
      emit(1, x, y, Math.cos(a) * v, Math.sin(a) * v, life * (0.7 + rand() * 0.5), size * (0.7 + rand() * 0.6), rgb(hexes[i % hexes.length]!));
    }
  };
  const seedMotes = () => {
    motesR = woolR;
    for (let i = 0; i < MOTES; i += 1) {
      const a = rand() * Math.PI * 2;
      const d = woolR * (0.9 + rand() * 0.9);
      const on = moving && q.quality === 2 && i < (unit > 1.1 ? 10 : 8);
      burstBuf.attrs.aO.setXYZW(i, Math.cos(a) * d, Math.sin(a) * d * 0.7 + woolR * 0.7, (rand() - 0.5) * 3, -(6 + rand() * 4));
      burstBuf.attrs.aT.setXYZW(i, 0, 3 + rand() * 2, on ? (2 + rand() * 1.5) * unit : 0, 3);
      const c = rgb(i % 2 ? "#8ff5ea" : "#bfe9ff");
      burstBuf.attrs.aC.setXYZW(i, c[0], c[1], c[2], rand());
    }
    burstDirty = true;
  };
  const putHole = (start: number, until: number, kind: Kind) => {
    const c = rgb(KIND[kind].tint);
    holeStart = start;
    holeUntil = until;
    holeKind = kind;
    burstBuf.attrs.aT.setXYZW(HOLE, start, until - start, (woolR * HOLE_R[kind]) / HOLE_SIZE, 2);
    burstBuf.attrs.aC.setXYZW(HOLE, c[0], c[1], c[2], 0);
    burstUntil = Math.max(burstUntil, until);
    burstDirty = true;
  };
  const openHole = (kind: Kind, land: number) => {
    const w = holeWindow(kind, time, land);
    if (holeUntil <= time) putHole(w.start, w.until, kind);
    else if (w.start <= holeUntil) putHole(Math.min(holeStart, w.start), Math.max(holeUntil, w.until), Math.max(holeKind, kind) as Kind);
    else pending = pending ? { start: pending.start, until: Math.max(pending.until, w.until), kind: Math.max(pending.kind, kind) as Kind } : { ...w, kind };
  };

  const liveBursts = () => {
    const t = burstBuf.attrs.aT;
    const out = { hole: false, sparks: 0, rings: 0, cues: 0 };
    for (let i = HOLE; i < POOL; i += 1) {
      const age = time - t.getX(i);
      if (age < 0 || age > t.getY(i) || t.getY(i) <= 0) continue;
      const type = t.getW(i);
      if (type === 2) out.hole = true;
      else if (type === 1) out.sparks += 1;
      else if (type === 0) out.rings += 1;
      else if (type === 5) out.cues += 1;
    }
    return out;
  };
  const applyQuality = () => {
    trailUniforms.uSegs.value = q.quality === 2 ? SEGS : SEGS / 2;
    wellUniforms.uStreak.value = q.quality === 2 ? 1 : 0;
    seedMotes();
  };
  const tmp = { x: 0, y: 0 };
  const tmp2 = { x: 0, y: 0 };
  let nStar = 0;
  let nTrail = 0;
  let power = 0;
  const putStar = (x: number, y: number, size: number, rot: number, kind: Kind, alpha: number, stretch: number, dir: number, seed: number, flash: number) => {
    if (nStar >= MAX_STARS) return;
    starBuf.attrs.aA.setXYZW(nStar, x, y, size, rot);
    starBuf.attrs.aB.setXYZW(nStar, kind, alpha, stretch, dir);
    starBuf.attrs.aC.setXY(nStar, seed, flash);
    nStar += 1;
  };
  const putTrail = (x: number, y: number, vx: number, vy: number, ax: number, ay: number, age: number, alpha: number, kind: Kind, size: number, mode: number, seed: number, s0 = 0, s1 = 0, s2 = 0, s3 = 0) => {
    if (nTrail >= MAX_STARS || !moving) return;
    if (q.quality === 0 && kind === 0) return;
    trailBuf.attrs.aP.setXYZW(nTrail, x, y, vx, vy);
    trailBuf.attrs.aQ.setXYZW(nTrail, ax, ay, age, alpha);
    trailBuf.attrs.aR.setXYZW(nTrail, kind, size, mode, seed);
    trailBuf.attrs.aS.setXYZW(nTrail, s0, s1, s2, s3);
    nTrail += 1;
  };
  const rotOf = (kind: Kind, seed: number, vx: number, vy: number) => {
    if (!moving) return 0;
    if (kind === 0) return seed * 6.28 + time * (seed > 0.5 ? 0.6 : -0.6);
    if (kind === 1) return Math.sin(time * 4 + seed * 20) * 0.3;
    if (kind === 3) return seed * 6.28 + time * 0.4;
    return -Math.atan2(vy, vx);
  };
  const spawnScale = (age: number, kind: Kind) => {
    const k = Math.min(1, age / (kind === 2 ? 0.08 : 0.18));
    if (!moving) return 1;
    return 0.4 + 0.6 * k + 0.35 * Math.sin(k * Math.PI);
  };
  const pulse = (strength: number, tau = 0.25) =>
    absorbs.push({ kind: 0, t0: time - 1, dur: 0, seed: 0, landed: true, at: time, still: false, x0: 0, y0: 0, r0: 0, th0: 0, turn: 0, rot0: 0, pulse: strength, tau, scale: 1 });

  const api: StarFx = {
    over,
    front,
    sky,
    glow,
    resize(w, h) {
      view.set(w, h);
      unit = Math.min(1.25, Math.max(1, Math.min(w, h * 0.6) / 390));
      trailUniforms.uUnit.value = unit;
      seedMotes();
    },
    setAnchor(x, y, r, ndcZ = 0, holeZ = ndcZ) {
      anchor.set(x, y);
      burstUniforms.uHoleZ.value = holeZ;
      woolR = r;
      wellUniforms.uRad.value = Math.min(230, Math.max(120, 3.4 * r));
      wellUniforms.uDepth.value = ndcZ;
      trailUniforms.uOrbit.value = 1.15 * r;
      const aspect = view.x / view.y;
      const reach = Math.max(wellUniforms.uRad.value, SKY_REACH * view.y);
      sky.uWell.value.set((x / view.x) * 2 * aspect - aspect, 1 - (y / view.y) * 2, (reach / view.y) * 2 * 1.7);
      if (motesR === 0 || Math.abs(r - motesR) > motesR * 0.15) seedMotes();
    },
    setNight(n) {
      night = n;
      burstUniforms.uNight.value = Math.max(0, (n - 0.5) * 2);
    },
    setStars(list) {
      frameNo += 1;
      if (!done) {
        for (const s of list) {
          if (taken.has(s.id)) continue;
          let l = live.get(s.id);
          if (!l) {
            l = { id: s.id, kind: s.kind, x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, age: 0, alpha: 1, scale: 1, seed: (s.id * 0.6180339887) % 1, seen: 0, hitAt: -10, hitX: 0, hitY: 0 };
            live.set(s.id, l);
            if (s.kind === 2 && moving) emit(4, Math.min(view.x, Math.max(0, s.x)), Math.min(view.y, Math.max(0, s.y)), 0, 0, 0.22, 46 * unit, rgb("#ffffff"));
          }
          l.kind = s.kind;
          l.x = s.x;
          l.y = s.y;
          l.vx = s.vx;
          l.vy = s.vy;
          l.ax = s.ax ?? 0;
          l.ay = s.ay ?? 0;
          l.age = s.age;
          l.alpha = s.alpha ?? 1;
          l.scale = s.scale ?? 1;
          l.seen = frameNo;
        }
      }
      for (const [id, l] of live) {
        if (l.seen === frameNo) continue;
        live.delete(id);
        if (!moving) {
          if (l.kind === 2) ring(Math.min(view.x - 12, Math.max(12, l.x)), Math.min(view.y - 12, Math.max(12, l.y)), 18 * unit, 0.4, "#8d86c0", 0.5);
          if (l.kind === 3) ring(Math.min(view.x - 12, Math.max(12, l.x)), Math.min(view.y - 12, Math.max(12, l.y)), 22 * unit, 0.5, TURQUOISE, 0.5);
          continue;
        }
        ghosts.push({ ...l, t0: time, life: l.kind === 2 ? 0.45 : l.kind === 3 ? 0.7 : 0.35 });
        if (l.kind === 3) {
          const ex = Math.min(view.x - 14, Math.max(14, l.x));
          const ey = Math.min(view.y - 14, Math.max(14, l.y));
          ring(ex, ey, 34 * unit, 0.7, TURQUOISE, 0.6);
          for (let i = 0; i < (q.quality === 2 ? 8 : 4); i += 1) {
            emit(1, ex + (rand() - 0.5) * 30, ey + (rand() - 0.5) * 30, (rand() - 0.5) * 50, -20 - rand() * 40, 0.7 + rand() * 0.4, (4 + rand() * 3) * unit, rgb(i % 2 ? TURQUOISE : "#e6fffb"), rand(), i * 0.05);
          }
        }
        if (l.kind === 2) {
          const ex = Math.min(view.x - 14, Math.max(14, l.x));
          const ey = Math.min(view.y - 14, Math.max(14, l.y));
          ring(ex, ey, 30 * unit, 0.6, "#8d86c0", 0.8);
          for (let i = 0; i < 7; i += 1) {
            emit(1, ex + (rand() - 0.5) * 36, ey + (rand() - 0.5) * 36, (rand() - 0.5) * 40, -10 - rand() * 30, 0.55 + rand() * 0.3, (5 + rand() * 3) * unit, rgb("#8d86c0"), rand(), i * 0.04);
          }
        }
      }
      for (const [id, until] of taken) if (time > until) taken.delete(id);
    },
    catchAt(x, y, kind) {
      const k = KIND[kind];
      if (!moving) {
        ring(x, y, 18 * unit, 0.2, k.ring);
        return;
      }
      ring(x, y, (kind === 0 ? 34 : kind === 1 ? 44 : kind === 2 ? 58 : 76) * unit, kind >= 2 ? 0.42 : 0.32, k.ring);
      if (kind === 1 && q.quality === 2) ring(x, y, 28 * unit, 0.3, "#ffb347", 0.8, 0.06);
      if (kind === 3 && q.quality > 0) {
        ring(x, y, 52 * unit, 0.45, "#e6fffb", 0.9, 0.05);
        ring(x, y, 104 * unit, 0.6, TURQUOISE, 0.7, 0.1);
      }
      if (kind === 2 && q.quality === 2) {
        ring(x, y, 44 * unit, 0.4, "#d47bff", 0.9, 0.05);
        ring(x, y, 72 * unit, 0.5, "#4fc3ff", 0.7, 0.1);
      }
      spray(x, y, kind === 0 ? 8 : kind === 1 ? 12 : kind === 2 ? 16 : 24, (kind >= 2 ? 230 : 170) * unit, kind === 2 ? RAMP : [k.sparkA, k.sparkB], (kind >= 2 ? 8 : 6.5) * unit, kind === 3 ? 0.6 : 0.45);
    },
    nudge(id, x, y) {
      const l = live.get(id);
      if (!moving) {
        ring(x, y, 14 * unit, 0.16, TURQUOISE, 0.7);
        return;
      }
      ring(x, y, 22 * unit, 0.22, TURQUOISE, 0.8);
      if (q.quality > 0) spray(x, y, 5, 110 * unit, ["#e6fffb", TURQUOISE], 4.5 * unit, 0.3);
      if (!l) return;
      const dx = l.x - x;
      const dy = l.y - y;
      const d = Math.hypot(dx, dy) || 1;
      l.hitAt = time;
      l.hitX = dx / d;
      l.hitY = dy / d;
    },
    miss(x, y) {
      ring(x, y, 14 * unit, 0.18, "#8f98c8", 0.45);
    },
    absorb(id) {
      const l = live.get(id);
      if (!l) return 0;
      live.delete(id);
      const k = KIND[l.kind];
      taken.set(id, time + 3);
      const base = { kind: l.kind, t0: time, seed: l.seed, landed: false, at: 0, x0: l.x, y0: l.y, r0: 0, th0: 0, turn: 0, rot0: 0, pulse: 0, tau: 0, scale: l.scale };
      if (!moving) {
        absorbs.push({ ...base, dur: 0.15, still: true });
        return 150;
      }
      const dx = l.x - anchor.x;
      const dy = l.y - anchor.y;
      const a: Absorb = {
        ...base,
        dur: k.dur,
        still: false,
        r0: Math.hypot(dx, dy),
        th0: Math.atan2(dy, dx),
        turn: turnDir(dx, dy, l.vx, l.vy, woolR) * k.turn * Math.PI * 2,
        rot0: rotOf(l.kind, l.seed, l.vx, l.vy),
      };
      absorbs.push(a);
      const flying = absorbs.filter((o) => !o.landed && !o.pulse && !o.still);
      if (flying.length > MAX_FLYING) {
        const old = flying[0]!;
        old.t0 = Math.min(old.t0, time - HIT_STOP - old.dur);
      }
      if (q.quality > 0) openHole(l.kind, time + HIT_STOP + k.dur);
      return Math.round((HIT_STOP + k.dur) * 1000);
    },
    beat(strength = 1) {
      ring(anchor.x, anchor.y, (60 + 20 * strength) * unit, 0.45, "#7cf3e6", 0.7);
      pulse(0.25 * strength);
    },
    go() {
      done = false;
      ring(anchor.x, anchor.y, 110 * unit, 0.5, "#bfe9ff", 0.9);
      spray(anchor.x, anchor.y, 10, 220 * unit, ["#7cf3e6", "#ffffff"], 6 * unit, 0.6, -Math.PI * 0.9, Math.PI * 0.8);
      pulse(0.5);
    },
    finish(counts) {
      for (const [, l] of live) spray(l.x, l.y, 4, 70 * unit, l.kind === 1 ? ["#fff3b0"] : ["#bfe6ff"], 5 * unit, 0.3);
      live.clear();
      ghosts.length = 0;
      done = true;
      const hexes: string[] = ["#7cf3e6", "#ffffff"];
      if (counts.gold > 0) hexes.push("#ffd45c", "#ffb347");
      if (counts.rainbow > 0) hexes.push(...RAMP);
      if (counts.turquoise > 0) hexes.push(TURQUOISE, "#e6fffb");
      ring(anchor.x, anchor.y, 270 * unit, moving ? 0.8 : 0.4, "#7cf3e6", 1);
      ring(anchor.x, anchor.y, 190 * unit, 0.7, "#ffffff", 0.8, 0.08);
      spray(anchor.x, anchor.y, 40, 420 * unit, hexes, 8 * unit, 0.9, -Math.PI, Math.PI);
      pulse(1.2, 0.7);
      exhale = time;
    },
    setQuality(level) {
      q.ceiling = level;
      if (q.quality === level) return;
      q.quality = level;
      applyQuality();
    },
    update(dt, t) {
      time = t;
      shared.uTime.value = t;
      if (drawing && dt > 0 && qualityStep(q, dt)) applyQuality();
      if (pending && time >= holeUntil) {
        if (pending.until > time) putHole(Math.max(time, pending.start), pending.until, pending.kind);
        pending = null;
      }
      nStar = 0;
      nTrail = 0;
      for (const [, l] of live) {
        const k = KIND[l.kind];
        const hit = moving ? Math.exp(-Math.max(0, t - l.hitAt) / NUDGE_S) : 0;
        const size = k.size * unit * l.scale * spawnScale(l.age, l.kind) * (1 + 0.28 * hit);
        const fadeIn = Math.min(1, l.age / 0.12);
        const nx = l.x + l.hitX * 6 * unit * hit;
        const ny = l.y + l.hitY * 6 * unit * hit;
        putTrail(l.x, l.y, l.vx, l.vy, l.ax, l.ay, l.age, l.alpha * fadeIn, l.kind, k.size * unit * l.scale, 0, l.seed);
        putStar(nx, ny, size, rotOf(l.kind, l.seed, l.vx, l.vy), l.kind, l.alpha * fadeIn, 1, 0, l.seed, 0.55 * hit);
        if (!moving && l.kind === 2) putStar(l.x, l.y, size, 0.785, 2, 0.6 * l.alpha, 1, 0, l.seed, 0);
      }
      for (let i = ghosts.length - 1; i >= 0; i -= 1) {
        const g = ghosts[i]!;
        const e = t - g.t0;
        if (e > g.life) {
          ghosts.splice(i, 1);
          continue;
        }
        const m = g.kind === 2 ? 0 : e;
        const x = g.x + g.vx * m + 0.5 * g.ax * m * m;
        const y = g.y + g.vy * m + 0.5 * g.ay * m * m;
        putTrail(x, y, g.vx + g.ax * m, g.vy + g.ay * m, g.ax, g.ay, g.age + m, g.alpha * (1 - e / g.life), g.kind, KIND[g.kind].size * unit * g.scale, g.kind === 2 ? 2 : 0, g.seed);
      }
      let flare = 0;
      let warp = 0;
      let kick = 0;
      let rainbow = 0;
      power = 0;
      const tint: Rgb3 = [0, 0, 0];
      let tintW = 0;
      for (let i = absorbs.length - 1; i >= 0; i -= 1) {
        const a = absorbs[i]!;
        const k = KIND[a.kind];
        if (a.pulse) {
          const e = t - a.at;
          flare += a.pulse * Math.min(1, e / 0.06) * Math.exp(-Math.max(0, e - 0.06) / a.tau);
          if (e > 3) absorbs.splice(i, 1);
          continue;
        }
        const s = Math.min(1, Math.max(0, (t - a.t0 - (a.still ? 0 : HIT_STOP)) / a.dur));
        const c = rgb(k.tint);
        if (a.still) {
          if (s < 1) putStar(a.x0, a.y0, k.size * unit * a.scale, 0, a.kind, 1 - s, 1, 0, a.seed, 0);
        } else if (s < 1) {
          const g = Math.pow(s, 1.5);
          spiralAt(a, g, anchor, trailUniforms.uOrbit.value, tmp);
          spiralAt(a, Math.min(1, g + 0.004), anchor, trailUniforms.uOrbit.value, tmp2);
          const dir = Math.atan2(tmp2.y - tmp.y, tmp2.x - tmp.x);
          const stretch = 1 + (k.stretch - 1) * smooth(0.05, 0.7, s);
          const shrink = (1 - 0.82 * smooth(0.4, 1, s)) * (a.scale + (1 - a.scale) * smooth(0, 0.4, s));
          const pre = t - a.t0 < HIT_STOP;
          const fade = 1 - smooth(0.93, 1, s);
          putTrail(0, 0, shrink, 0, 0, 0, 1, fade, a.kind, k.size * unit, 1, a.seed, a.r0, a.th0, a.turn, g);
          putStar(tmp.x, tmp.y, k.size * unit * (pre ? 1.35 : 1) * shrink, a.kind === 2 ? -dir : a.rot0 + s * a.turn, a.kind, fade, stretch, dir, a.seed, pre ? 1 : Math.max(0, 0.5 - s * 4));
          power += k.well * (0.25 + 0.75 * s);
          warp += k.well * smooth(0, 1, s);
          if (a.kind === 2) rainbow = Math.max(rainbow, smooth(0, 0.4, s));
          tint[0] += c[0] * k.well;
          tint[1] += c[1] * k.well;
          tint[2] += c[2] * k.well;
          tintW += k.well;
        }
        if (s >= 1) {
          if (!a.landed) {
            a.landed = true;
            a.at = t;
            if (!a.still) {
              ring(anchor.x, anchor.y, k.shock * unit, k.shockMs / 1000, k.ring, 0.9);
              if (a.kind === 2 && q.quality === 2) {
                ring(anchor.x, anchor.y, k.shock * unit * 0.72, 0.55, "#d47bff", 0.8, 0.06);
                ring(anchor.x, anchor.y, k.shock * unit * 0.5, 0.5, "#4fc3ff", 0.7, 0.12);
              }
              if (a.kind === 3 && q.quality > 0) {
                ring(anchor.x, anchor.y, k.shock * unit * 0.7, 0.6, "#e6fffb", 0.85, 0.07);
                ring(anchor.x, anchor.y, k.shock * unit * 1.4, 0.9, TURQUOISE, 0.6, 0.14);
              }
              spray(anchor.x, anchor.y, k.sparks, (150 + 60 * a.kind) * unit, a.kind === 2 ? RAMP : [k.sparkA, k.sparkB, "#7cf3e6"], 6 * unit, 0.55, -Math.PI * 0.95, Math.PI * 0.9);
            }
            onLand?.(a.kind);
          }
          const e = t - a.at;
          const attack = a.still ? 0.15 : 0.06;
          const w = k.peak * Math.min(1, e / attack) * Math.exp(-Math.max(0, e - attack) / k.tau);
          flare += w;
          tint[0] += c[0] * w;
          tint[1] += c[1] * w;
          tint[2] += c[2] * w;
          tintW += w;
          if (!a.still) {
            power += k.well * Math.exp(-e / 0.22);
            warp += k.well * Math.exp(-5 * e) * Math.cos(16 * e);
            kick += k.kick * Math.exp(-9 * e) * Math.sin(24 * e);
            if (a.kind === 2) rainbow = Math.max(rainbow, Math.exp(-e / 0.3));
          }
          if (e > 4) absorbs.splice(i, 1);
        }
      }
      const out = t - exhale;
      if (out >= 0 && out < 0.7 && moving) {
        power += 1.1 * Math.sin((out / 0.7) * Math.PI);
        wellUniforms.uDir.value = -1;
      } else wellUniforms.uDir.value = 1;
      glow.value = Math.min(2, flare);
      glow.kick = moving ? kick : 0;
      if (tintW > 0) glow.tint = [tint[0] / tintW, tint[1] / tintW, tint[2] / tintW];
      wellUniforms.uTint.value.set(glow.tint[0], glow.tint[1], glow.tint[2]);
      wellUniforms.uPower.value = q.quality > 0 && moving ? Math.min(1.6, power) : 0;
      wellUniforms.uRainbow.value = rainbow;
      wellUniforms.uSpin.value += dt * (1.5 + 7 * Math.min(1.6, power));
      well.visible = wellUniforms.uPower.value > 0.004;
      sky.uWarp.value = q.quality > 0 && moving ? Math.max(-0.5, Math.min(1.4, warp * 0.9)) : 0;

      starBuf.geo.instanceCount = nStar;
      trailBuf.geo.instanceCount = nTrail;
      for (const a of Object.values(starBuf.attrs)) a.needsUpdate = true;
      for (const a of Object.values(trailBuf.attrs)) a.needsUpdate = true;
      if (burstDirty) {
        for (const a of Object.values(burstBuf.attrs)) a.needsUpdate = true;
        burstDirty = false;
      }
      stars.visible = nStar > 0;
      trails.visible = nTrail > 0;
      bursts.visible = (night > 0.5 && moving && q.quality === 2) || t < burstUntil;
      drawing = stars.visible || trails.visible || t < burstUntil || well.visible || sky.uWarp.value !== 0;
    },
    cue(x, y, kind = 2) {
      const m = 12;
      emit(5, Math.min(view.x - m, Math.max(m, x)), Math.min(view.y - m, Math.max(m, y)), 0, 0, 0.4, 16 * unit, rgb(kind === 1 ? "#ffe7a3" : "#e9e4ff"), rand());
    },
    clear() {
      live.clear();
      ghosts.length = 0;
      taken.clear();
      done = false;
      for (let i = HOLE + 1; i < POOL; i += 1) if (burstBuf.attrs.aT.getW(i) === 5) burstBuf.attrs.aT.setY(i, 0);
      burstDirty = true;
    },
    active() {
      return drawing;
    },
    stats() {
      return {
        quality: q.quality,
        stars: stars.visible ? nStar : 0,
        trails: trails.visible ? nTrail : 0,
        well: well.visible,
        bursts: bursts.visible,
        warp: sky.uWarp.value,
        power: wellUniforms.uPower.value,
        flying: absorbs.filter((o) => !o.landed && !o.pulse).length,
        lead: stars.visible ? [starBuf.attrs.aA.getX(0), starBuf.attrs.aA.getY(0)] : null,
        ...liveBursts(),
      };
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
  return api;
}
