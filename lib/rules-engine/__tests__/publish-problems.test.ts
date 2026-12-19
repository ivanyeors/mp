import { describe, expect, it } from "vitest";
import { graphToRf, problemLine, publishProblems, withOverlay } from "../graph-rf";
import { DEFAULT_TEMPLATE_IDS, premiumHandGraph } from "../fixtures";
import type { RuleGraphJson } from "../types";
import { validateForPublish } from "../validate";

const bolsterDraftWithoutFallback = (): RuleGraphJson => ({
  nodes: [
    { id: "in-height", type: "input", inputKey: "height_cm" },
    {
      id: "rng-height",
      type: "range",
      inputKey: "height_cm",
      unit: "cm",
      bands: [
        { id: "b-short", label: "short", minCm: 1, maxCm: 100 },
        { id: "b-medium", label: "medium", minCm: 100, maxCm: 165 },
        { id: "b-long", label: "long", minCm: 165, maxCm: 200 },
      ],
    },
    { id: "sz-short", type: "size-output", size: "short" },
    { id: "tpl-short", type: "template-output", size: "short", templateId: "65" },
    { id: "sz-medium", type: "size-output", size: "medium" },
    { id: "tpl-medium", type: "template-output", size: "medium", templateId: "64" },
    { id: "sz-long", type: "size-output", size: "long" },
    { id: "tpl-long", type: "template-output", size: "long", templateId: "63" },
  ],
  edges: [
    { id: "e-in-h", source: "in-height", target: "rng-height" },
    { id: "e-h-short", source: "rng-height", target: "sz-short", handle: "b-short" },
    { id: "e-tpl-short", source: "sz-short", target: "tpl-short" },
    { id: "e-h-medium", source: "rng-height", target: "sz-medium", handle: "b-medium" },
    { id: "e-tpl-medium", source: "sz-medium", target: "tpl-medium" },
    { id: "e-h-long", source: "rng-height", target: "sz-long", handle: "b-long" },
    { id: "e-tpl-long", source: "sz-long", target: "tpl-long" },
  ],
});

describe("a blocked publish says what is wrong, where, and what to do", () => {
  it("lists a missing Fallback as a whole-graph problem that says how to add one", () => {
    const g = bolsterDraftWithoutFallback();
    const errors = validateForPublish("mbolster", g);
    expect(errors.map((e) => e.code)).toEqual(["no-fallback"]);

    const [problem] = publishProblems(errors, g.nodes);
    expect(problem!.where).toBeNull();
    expect(problem!.message).toContain("Add one (Add node, then Fallback)");
    expect(problem!.message).toContain("pick its length");
  });

  it("publishes once a Fallback with no connections is added", () => {
    const g = bolsterDraftWithoutFallback();
    g.nodes.push({ id: "fb", type: "fallback", size: "medium", templateId: "64" });
    expect(validateForPublish("mbolster", g)).toEqual([]);
  });

  it("names the node the way the canvas shows it, then the fix", () => {
    const g = premiumHandGraph(DEFAULT_TEMPLATE_IDS);
    const rng = g.nodes.find((n) => n.id === "rng-shoulder");
    if (rng?.type !== "range") throw new Error("expected range");
    rng.bands[2]!.minCm = 41;

    const gap = publishProblems(validateForPublish("premium-mpillow", g), g.nodes).find(
      (p) => p.nodeId === "rng-shoulder",
    );
    expect(gap?.where).toBe("Range · shoulder_length_cm");
    expect(problemLine(gap!)).toBe(
      'Range · shoulder_length_cm: There is a gap between bands "S" and "M". Set the Min of "M" to the Max of "S".',
    );
  });

  it("shows every problem on a node, not only the last", () => {
    const g = premiumHandGraph(DEFAULT_TEMPLATE_IDS);
    const rng = g.nodes.find((n) => n.id === "rng-shoulder");
    if (rng?.type !== "range") throw new Error("expected range");
    rng.bands[2]!.minCm = 41;
    const edge = g.edges.find((e) => e.source === "rng-shoulder");
    delete edge!.handle;

    const errors = validateForPublish("premium-mpillow", g);
    const rf = graphToRf(g);
    const shown = withOverlay(rf.nodes, rf.edges, errors, new Set()).nodes.find(
      (n) => n.id === "rng-shoulder",
    );
    expect(shown?.data.error).toContain("There is a gap between bands");
    expect(shown?.data.error).toContain("without a band");
  });
});
