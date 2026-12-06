import { describe, expect, it } from "vitest";

import { evaluate } from "../evaluate";
import { DEFAULT_TEMPLATE_IDS } from "../fixtures";
import { graphInputLimits, limitInUnit, limitText, outOfRangeInputs } from "../input-limits";
import { basicSeedGraph } from "../seeds";
import { CM_PER_INCH, inchesToCm, roundCm } from "../units";
import { validateForPublish } from "../validate";
import type { RangeNode, RuleGraphJson } from "../types";

const IN_12 = roundCm(inchesToCm(12));
const IN_28 = roundCm(inchesToCm(28));

function closedShoulder(minCm: number | null, maxCm: number | null): RuleGraphJson {
  const graph = structuredClone(basicSeedGraph(DEFAULT_TEMPLATE_IDS));
  const range = graph.nodes.find((n) => n.id === "rng-shoulder") as RangeNode;
  range.bands = range.bands.map((b) =>
    b.label === "XS" ? { ...b, minCm } : b.label === "XL" ? { ...b, maxCm } : b,
  );
  return graph;
}

const shoulder = (cm: number) => ({ shoulder_length_cm: cm });

describe("Rules Engine input limits", () => {
  it("are the outer edges of the Range bands, as staff typed them", () => {
    expect(graphInputLimits(closedShoulder(IN_12, IN_28))).toEqual({
      shoulder_length_cm: { minCm: IN_12, maxCm: IN_28 },
    });
  });

  it("leave an open edge unlimited, so the seeded graphs refuse nothing", () => {
    const open = basicSeedGraph(DEFAULT_TEMPLATE_IDS);
    expect(graphInputLimits(open)).toEqual({ shoulder_length_cm: { minCm: null, maxCm: null } });
    for (const cm of [0.5, 1000]) {
      const r = evaluate("basic-mpillow", open, shoulder(cm));
      expect("error" in r).toBe(false);
    }
  });

  it("let a shopper enter exactly the lowest Min and the highest Max", () => {
    const graph = closedShoulder(IN_12, IN_28);
    const atMin = evaluate("basic-mpillow", graph, shoulder(IN_12));
    const atMax = evaluate("basic-mpillow", graph, shoulder(IN_28));
    if ("error" in atMin || "error" in atMax) throw new Error("an edge value was refused");
    expect(atMin.size).toBe("XS");
    expect(atMax.size).toBe("XL");
    expect(atMax.usedFallback).toBe(false);
  });

  it("keep inner band edges as they were: a value on one belongs to the band above", () => {
    const r = evaluate("basic-mpillow", closedShoulder(IN_12, IN_28), shoulder(40.01));
    if ("error" in r) throw new Error(r.error);
    expect(r.size).toBe("M");
  });

  it("refuse a value outside, naming it, instead of quietly answering with the Fallback", () => {
    const graph = closedShoulder(IN_12, IN_28);
    for (const cm of [IN_12 - 0.01, IN_28 + 0.01, 500]) {
      const r = evaluate("basic-mpillow", graph, shoulder(cm));
      if (!("error" in r)) throw new Error(`${cm} cm got a recommendation`);
      expect(r.outOfRange).toEqual([
        { key: "shoulder_length_cm", valueCm: cm, limit: { minCm: IN_12, maxCm: IN_28 } },
      ]);
    }
  });

  it("take the values every Range node on the same measurement accepts", () => {
    const graph = closedShoulder(IN_12, IN_28);
    graph.nodes.push({
      id: "rng-shoulder-2",
      type: "range",
      inputKey: "shoulder_length_cm",
      bands: [{ id: "b-only", minCm: 35, maxCm: 80, label: "only" }],
    });
    expect(graphInputLimits(graph).shoulder_length_cm).toEqual({ minCm: 35, maxCm: IN_28 });
    expect(outOfRangeInputs(graph, shoulder(32))).toHaveLength(1);
    expect(outOfRangeInputs(graph, shoulder(36))).toHaveLength(0);
  });

  it("block publishing Range nodes on one measurement that share no value", () => {
    const graph = closedShoulder(IN_12, IN_28);
    graph.nodes.push({
      id: "rng-shoulder-2",
      type: "range",
      inputKey: "shoulder_length_cm",
      bands: [{ id: "b-only", minCm: 80, maxCm: 90, label: "only" }],
    });
    const codes = validateForPublish("basic-mpillow", graph).map((e) => e.code);
    expect(codes).toContain("range-limits-disjoint");
    expect(validateForPublish("basic-mpillow", closedShoulder(IN_12, IN_28)).map((e) => e.code)).not.toContain(
      "range-limits-disjoint",
    );
  });

  it("show shoppers limits rounded inward, so every number shown is accepted", () => {
    const seedish = { minCm: 36.01, maxCm: 52.01 };
    const shown = limitInUnit(seedish, CM_PER_INCH, 2);
    expect(shown).toEqual({ min: 14.18, max: 20.47 });
    expect(roundCm(inchesToCm(shown.min!))).toBeGreaterThanOrEqual(seedish.minCm);
    expect(roundCm(inchesToCm(shown.max!))).toBeLessThanOrEqual(seedish.maxCm);
    expect(limitInUnit({ minCm: IN_12, maxCm: IN_28 }, CM_PER_INCH, 2)).toEqual({ min: 12, max: 28 });
    expect(limitInUnit({ minCm: 121.92, maxCm: 198.12 }, 1, 1)).toEqual({ min: 122, max: 198.1 });
  });

  it("word the limit for whichever edges are set", () => {
    expect(limitText({ minCm: IN_12, maxCm: IN_28 }, CM_PER_INCH, 2, "in")).toBe("between 12 and 28 in");
    expect(limitText({ minCm: 30, maxCm: null }, 1, 2, "cm")).toBe("at least 30 cm");
    expect(limitText({ minCm: null, maxCm: 70 }, 1, 2, "cm")).toBe("at most 70 cm");
    expect(limitText({ minCm: null, maxCm: null }, 1, 2, "cm")).toBeNull();
  });
});
