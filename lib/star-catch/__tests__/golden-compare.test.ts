import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { changedCases, formatGolden, type GoldenFile } from "./golden-compare";

const text = readFileSync(join(__dirname, "golden.json"), "utf8");
const golden = JSON.parse(text) as GoldenFile;
const copy = (): GoldenFile => JSON.parse(text) as GoldenFile;

describe("the golden generator's guard", () => {
  it("accepts the same cases, new cases, and a new source hash", () => {
    expect(changedCases(golden, copy())).toEqual([]);
    const added = copy();
    added.cases.push({ ...added.cases[0], name: "a new case" });
    expect(changedCases(golden, added)).toEqual([]);
    const rehashed = copy();
    rehashed.sourceSha256 = "0".repeat(64);
    expect(changedCases(golden, rehashed)).toEqual([]);
    expect(changedCases(null, copy())).toEqual([]);
  });

  it("refuses a changed result, schedule, events or input under the same SIM_VERSION", () => {
    const name = golden.cases[5].name;
    const score = copy();
    score.cases[5].result.score += 10;
    expect(changedCases(golden, score)).toEqual([`${name} (result)`]);
    const schedule = copy();
    schedule.cases[5].scheduleSha256 = "f".repeat(64);
    expect(changedCases(golden, schedule)).toEqual([`${name} (schedule)`]);
    const events = copy();
    events.cases[5].eventsSha256 = "e".repeat(64);
    expect(changedCases(golden, events)).toEqual([`${name} (events)`]);
    const input = copy();
    input.cases[5].taps = input.cases[5].taps.slice(3);
    expect(changedCases(golden, input)[0]).toMatch(/^.+ \(input/);
    const removed = copy();
    removed.cases.splice(5, 1);
    expect(changedCases(golden, removed)).toEqual([`${name} (removed)`]);
  });

  it("allows any change once SIM_VERSION is bumped", () => {
    const bumped = copy();
    bumped.sim += 1;
    bumped.cases[5].result.score += 10;
    expect(changedCases(golden, bumped)).toEqual([]);
  });

  it("is written one case per line", () => {
    expect(text).toBe(formatGolden(golden));
    expect(text.split("\n").length).toBe(golden.cases.length + 3);
  });
});
