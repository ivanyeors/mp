import type { FieldId } from "./field";
import type { Sky } from "./rules";
import type { Star } from "./schedule";

function at(star: Star, e: number, p0: number, p1: number, p2: number): number {
  const l = star.lifeMs;
  const u = l - e;
  if (star.curve) return Math.floor((u * u * p0 + 2 * u * e * p1 + e * e * p2) / (l * l));
  return Math.floor((u * p0 + e * p2) / l);
}

export function starX(star: Star, e: number): number {
  return at(star, e, star.x0, star.x1, star.x2);
}

export function starY(star: Star, e: number): number {
  return at(star, e, star.y0, star.y1, star.y2);
}

export function depthPct(sky: Sky, field: FieldId, y: number): number {
  const hz = sky.horizon[field];
  const down = Math.min(hz, Math.max(0, y));
  return 100 - Math.floor(((100 - sky.farPct) * down) / hz);
}

export function reachAt(sky: Sky, field: FieldId, star: Star, y: number): number {
  return Math.floor((star.radius * depthPct(sky, field, y)) / 100);
}
