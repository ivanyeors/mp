import { describe, expect, it } from "vitest";
import type { FieldId } from "../field";
import { replay as replayCurrent, type Result } from "../round";
import { RULES as RULES_CURRENT } from "../rules";
import { replay } from "../v1/round";
import { RULES } from "../v1/rules";
import { buildStars } from "../v1/schedule";
import { FROZEN_SOURCE_SHA256 } from "../version";
import golden from "./golden-v1.json";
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

describe("golden vectors of sim version 1, replayed by the frozen v1 core", () => {
  it("were written for version 1 from the source now frozen in v1/", () => {
    expect(golden.sim).toBe(1);
    expect(golden.sourceSha256).toBe(FROZEN_SOURCE_SHA256[1]);
    expect(coreSourceSha256("v1")).toBe(FROZEN_SOURCE_SHA256[1]);
    expect(cases.length).toBe(48);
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

  it("would not be re-derived by the version 2 core, so the version matters", () => {
    const differ = cases.filter((c) => {
      const out = replayCurrent(RULES_CURRENT, c.seed, c.field, c.taps);
      return !out || JSON.stringify(out.result) !== JSON.stringify(c.result);
    });
    expect(differ.length).toBeGreaterThan(cases.length / 2);
  });
});
