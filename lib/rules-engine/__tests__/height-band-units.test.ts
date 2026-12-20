import { describe, expect, it } from "vitest";
import { evaluate } from "../evaluate";
import { bandsNoShopperReaches } from "../input-limits";
import { mbolsterSeedGraph } from "../seeds";
import type { RangeBand, RangeNode, RuleGraphJson } from "../types";
import { fromBandUnit, inchesToCm, roundCm, toBandUnit } from "../units";
import { validateForPublish } from "../validate";

const templates = { short: "t-short", medium: "t-medium", long: "t-long" };

function withHeightBands(bands: RangeBand[], unit?: RangeNode["unit"]): RuleGraphJson {
  const g = mbolsterSeedGraph(templates);
  const rng = g.nodes.find((n) => n.id === "rng-height");
  if (rng?.type !== "range") throw new Error("expected the height Range");
  rng.bands = bands.map((b, i) => ({ ...b, id: rng.bands[i]!.id }));
  if (unit) rng.unit = unit;
  return g;
}

const inches = (n: number) => roundCm(inchesToCm(n));

const typedCmIntoInchFields: RangeBand[] = [
  { id: "", minCm: inches(1), maxCm: inches(100), label: "short" },
  { id: "", minCm: inches(100), maxCm: inches(165), label: "medium" },
  { id: "", minCm: inches(165), maxCm: inches(200), label: "long" },
];

const typedCm: RangeBand[] = [
  { id: "", minCm: 1, maxCm: 100, label: "short" },
  { id: "", minCm: 100, maxCm: 165, label: "medium" },
  { id: "", minCm: 165, maxCm: 200, label: "long" },
];

describe("Mbolster height bands and their unit", () => {
  it("centimetre numbers typed into inch fields send a 181 cm shopper to short", () => {
    const r = evaluate("mbolster", withHeightBands(typedCmIntoInchFields), { height_cm: 181 });
    expect("error" in r ? r.error : r.size).toBe("short");
  });

  it("refuses to publish bands no shopper's height can reach, naming the bands", () => {
    const errors = validateForPublish("mbolster", withHeightBands(typedCmIntoInchFields));
    const unreachable = errors.filter((e) => e.code === "band-unreachable");
    expect(unreachable.map((e) => e.nodeId)).toEqual(["rng-height"]);
    expect(unreachable[0]!.message).toContain('bands "medium" and "long"');
    expect(unreachable[0]!.message).not.toContain('"short"');
    expect(unreachable[0]!.message).toContain("switch them to cm");
  });

  it("a band reaching below the shortest height is unreachable too", () => {
    const low: RangeBand[] = [
      { id: "a", minCm: null, maxCm: 70, label: "tiny" },
      { id: "b", minCm: 70, maxCm: 150, label: "short" },
      { id: "c", minCm: 150, maxCm: null, label: "long" },
    ];
    expect(bandsNoShopperReaches("height_cm", low).map((b) => b.label)).toEqual(["tiny"]);
  });

  it("the same numbers authored in cm publish and send 181 cm to long", () => {
    const g = withHeightBands(typedCm, "cm");
    expect(validateForPublish("mbolster", g)).toEqual([]);
    const r = evaluate("mbolster", g, { height_cm: 181 });
    expect("error" in r ? r.error : r.size).toBe("long");
  });

  it("the seeded Mbolster graph still publishes", () => {
    expect(validateForPublish("mbolster", mbolsterSeedGraph(templates))).toEqual([]);
  });

  it("measurements with no human limit are never flagged", () => {
    const far: RangeBand[] = [{ id: "a", minCm: 900, maxCm: 1000, label: "huge" }];
    expect(bandsNoShopperReaches("shoulder_length_cm", far)).toEqual([]);
  });
});

describe("band unit conversion", () => {
  it("shows and reads cm as typed", () => {
    expect(toBandUnit(165, "cm")).toBe(165);
    expect(fromBandUnit(165, "cm")).toBe(165);
  });

  it("shows and reads inches through cm storage", () => {
    expect(fromBandUnit(100, "in")).toBe(254);
    expect(toBandUnit(254, "in")).toBe(100);
    expect(toBandUnit(fromBandUnit(64.96, "in"), "in")).toBe(64.96);
  });
});
