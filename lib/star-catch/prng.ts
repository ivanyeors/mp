export interface Rng {
  next(): number;
  below(n: number): number;
  range(lo: number, hi: number): number;
}

export function rng(seed: number, stream: number): Rng {
  let a = (seed ^ Math.imul(stream, 0x9e3779b1)) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  const below = (n: number) => Math.floor((next() * n) / 4294967296);
  return { next, below, range: (lo: number, hi: number) => lo + below(hi - lo + 1) };
}
