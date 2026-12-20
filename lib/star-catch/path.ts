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
