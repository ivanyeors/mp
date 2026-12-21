import { describe, expect, it } from "vitest";
import type { FieldId } from "../field";
import { RULES } from "../rules";
import { replay, type Result } from "../round";
import { buildStars } from "../schedule";
import { SIM_VERSION } from "../version";
import golden from "./golden.json";
import { coreSourceSha256, sha256 } from "./helpers";

interface Case {
  name: string;
  seed: number;
  field: FieldId;
  taps: number[];
  scheduleSha256: string;
  result: Result;
  eventsSha256: string;
}

const cases = golden.cases as Case[];

describe("golden vectors", () => {
  it("were written for this SIM_VERSION (2) and this core source", () => {
    expect(SIM_VERSION).toBe(2);
    expect(golden.sim).toBe(SIM_VERSION);
    expect(golden.sourceSha256).toBe(coreSourceSha256());
  });

  it("cover the cases the issue lists", () => {
    expect(cases.length).toBe(56);
  });

  for (const c of cases) {
    it(c.name, () => {
      expect(sha256(buildStars(RULES, c.seed, c.field))).toBe(c.scheduleSha256);
      const out = replay(RULES, c.seed, c.field, c.taps);
      expect(out).not.toBeNull();
      expect(out!.result).toEqual(c.result);
      expect(sha256(out!.events)).toBe(c.eventsSha256);
    });
  }
});
