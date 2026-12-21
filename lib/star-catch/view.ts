import { FIELDS, type FieldId } from "./field";
import { RULES, type Sky } from "./rules";
import type { Star } from "./schedule";

export const MIN_FIELD_PX = 220;

export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ViewRect {
  field: FieldId;
  s: number;
  ox: number;
  oy: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Motion extends Point {
  vx: number;
  vy: number;
  ax: number;
  ay: number;
}

export function fitField(region: Region, field: FieldId): ViewRect {
  const { w, h } = FIELDS[field];
  const s = Math.min(region.width / w, region.height / h);
  return {
    field,
    s,
    ox: region.left + (region.width - w * s) / 2,
    oy: region.top + (region.height - h * s) / 2,
    width: w * s,
    height: h * s,
  };
}

export function fieldRect(input: { vw: number; top: number; floor: number; field: FieldId }): ViewRect | null {
  const height = input.floor - input.top;
  if (!(input.vw > 0) || !(height > 0)) return null;
  const rect = fitField({ left: 0, top: input.top, width: input.vw, height }, input.field);
  return rect.height < MIN_FIELD_PX ? null : rect;
}

export function fieldToView(rect: ViewRect, x: number, y: number): Point {
  return { x: rect.ox + x * rect.s, y: rect.oy + y * rect.s };
}

export function viewToField(rect: ViewRect, clientX: number, clientY: number): Point {
  return {
    x: Math.floor((clientX - rect.ox) / rect.s + 0.5),
    y: Math.floor((clientY - rect.oy) / rect.s + 0.5),
  };
}

function axis(star: Star, e: number, p0: number, p1: number, p2: number): [number, number, number] {
  const l = star.lifeMs;
  const u = l - e;
  if (!star.curve) return [(u * p0 + e * p2) / l, (p2 - p0) / l, 0];
  const l2 = l * l;
  return [
    (u * u * p0 + 2 * u * e * p1 + e * e * p2) / l2,
    (2 * u * (p1 - p0) + 2 * e * (p2 - p1)) / l2,
    (2 * (p0 - 2 * p1 + p2)) / l2,
  ];
}

export function starPosF(star: Star, e: number): Point {
  return { x: axis(star, e, star.x0, star.x1, star.x2)[0], y: axis(star, e, star.y0, star.y1, star.y2)[0] };
}

export function starMotionF(star: Star, e: number): Motion {
  const [x, vx, ax] = axis(star, e, star.x0, star.x1, star.x2);
  const [y, vy, ay] = axis(star, e, star.y0, star.y1, star.y2);
  return { x, y, vx, vy, ax, ay };
}

export function depthF(field: FieldId, y: number, sky: Sky = RULES.sky): number {
  const hz = sky.horizon[field];
  return 1 - ((100 - sky.farPct) / 100) * (Math.min(hz, Math.max(0, y)) / hz);
}

export function reachF(radius: number, field: FieldId, y: number, sky: Sky = RULES.sky): number {
  return radius * depthF(field, y, sky);
}

export const SET_PCT = 9;

export function settingF(field: FieldId, y: number, sky: Sky = RULES.sky): number {
  const hz = sky.horizon[field];
  const band = (hz * SET_PCT) / 100;
  const k = Math.min(1, Math.max(0, (hz - y) / band));
  return k * k * (3 - 2 * k);
}
