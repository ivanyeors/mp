import { describe, expect, it } from "vitest";

import { nextPoem } from "@/hooks/use-star-catch";
import { COPY } from "../copy";

const SYLLABLES: Record<string, number> = {
  a: 1,
  before: 2,
  becomes: 2,
  catch: 1,
  cosmic: 2,
  deep: 1,
  each: 1,
  fall: 1,
  falling: 2,
  feed: 1,
  fleece: 1,
  for: 1,
  freckle: 2,
  full: 1,
  grazes: 2,
  hungry: 2,
  hush: 1,
  in: 1,
  is: 1,
  it: 1,
  its: 1,
  light: 1,
  like: 1,
  little: 2,
  looks: 1,
  made: 1,
  more: 1,
  mouth: 1,
  night: 1,
  of: 1,
  on: 1,
  one: 1,
  opens: 2,
  quick: 1,
  ripe: 1,
  seeds: 1,
  set: 1,
  sheep: 1,
  sky: 1,
  soft: 1,
  space: 1,
  star: 1,
  stars: 1,
  swallows: 2,
  tastes: 1,
  the: 1,
  they: 1,
  upward: 2,
  wide: 1,
  wool: 1,
};

const count = (line: string) =>
  line
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      expect(SYLLABLES, `"${w}" needs a syllable count in the table`).toHaveProperty(w);
      return SYLLABLES[w];
    })
    .reduce((a, b) => a + b, 0);

describe("the poems", () => {
  it("there are several, so a new opening can show a different one", () => {
    expect(COPY.invite.poems.length).toBeGreaterThanOrEqual(4);
    expect(new Set(COPY.invite.poems.map((p) => p.join("/"))).size).toBe(COPY.invite.poems.length);
  });

  it.each(COPY.invite.poems.map((p) => [p.join(" / "), p] as const))("%s is a haiku: 5, 7, 5 syllables", (_, poem) => {
    expect(poem.map(count)).toEqual([5, 7, 5]);
  });

  it("each hints at the game: stars, and the sheep that eats them, and nothing of points, rules or How to play", () => {
    for (const poem of COPY.invite.poems) {
      const text = poem.join(" ").toLowerCase();
      expect(text).toMatch(/star|light|sky/);
      expect(text).toMatch(/sheep|wool|fleece/);
      expect(text).not.toMatch(/point|how to play|combo|gold|rainbow|stardust|leaderboard|—/);
    }
  });

  it("copy rules: sentence case, no em dashes", () => {
    for (const poem of COPY.invite.poems) {
      expect(poem[0][0]).toBe(poem[0][0].toUpperCase());
      for (const line of poem.slice(1)) expect(line[0]).toBe(line[0].toLowerCase());
      for (const line of poem) expect(line).not.toMatch(/[—–]/);
    }
    expect(COPY.invite.sr).not.toMatch(/[—–]|points?\b/i);
  });
});

describe("nextPoem", () => {
  const n = COPY.invite.poems.length;
  const rands = Array.from({ length: 50 }, (_, i) => i / 50).concat([0.999999, 1, -1, Number.NaN]);

  it("never repeats the poem just shown, whatever chance says, and stays in range", () => {
    for (let prev = 0; prev < n; prev += 1) {
      const picks = new Set(rands.map((r) => nextPoem(prev, n, r)));
      expect(picks.has(prev)).toBe(false);
      for (const p of picks) expect(p >= 0 && p < n).toBe(true);
      expect(picks.size).toBe(n - 1);
    }
  });

  it("the first opening can show any poem", () => {
    const picks = new Set(rands.map((r) => nextPoem(null, n, r)));
    expect([...picks].sort()).toEqual(Array.from({ length: n }, (_, i) => i));
  });
});
