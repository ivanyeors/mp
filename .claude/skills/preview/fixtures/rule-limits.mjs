// Scenario "measurement-limits": Staff closed the outer Range bands in the Rules
// Engine, so the configurator accepts shoulder 12–28 in (Premium) and height
// 48–78 in (Mbolster) and refuses anything outside. A later version than the
// default Premium graph in results.mjs, so it is the one published, and the
// same graph as the Premium draft the workbench opens. Made up.

const inCm = (inches) => Math.round(inches * 2.54 * 100) / 100;

const SHOULDER_BANDS = [
  { id: "b-xs", minCm: inCm(12), maxCm: 36.01, label: "XS" },
  { id: "b-s", minCm: 36.01, maxCm: 40.01, label: "S" },
  { id: "b-m", minCm: 40.01, maxCm: 46.01, label: "M" },
  { id: "b-l", minCm: 46.01, maxCm: 52.01, label: "L" },
  { id: "b-xl", minCm: 52.01, maxCm: inCm(28), label: "XL" },
];

const HEIGHT_BANDS = [
  { id: "b-short", minCm: inCm(48), maxCm: 150, label: "short" },
  { id: "b-medium", minCm: 150, maxCm: 180.01, label: "medium" },
  { id: "b-long", minCm: 180.01, maxCm: inCm(78), label: "long" },
];

function sizeGraph(inputKey, bands, fallbackSize) {
  const nodes = [
    { id: "in", type: "input", inputKey },
    { id: "rng", type: "range", inputKey, bands },
    { id: "fb", type: "fallback", size: fallbackSize, templateId: null },
  ];
  const edges = [{ id: "e-in", source: "in", target: "rng" }];
  for (const band of bands) {
    nodes.push({ id: `sz-${band.label}`, type: "size-output", size: band.label });
    edges.push({ id: `e-${band.label}`, source: "rng", target: `sz-${band.label}`, handle: band.id });
  }
  return { nodes, edges };
}

export default function ruleLimits({ scenario, now }) {
  if (scenario !== "measurement-limits") return {};
  const at = new Date(now.getTime() - 3_600_000).toISOString();
  const row = (n, flow, graph) => ({
    id: `00000000-0000-4000-b900-00000000000${n}`,
    flow,
    version: 9,
    status: "published",
    graph,
    created_at: at,
    updated_at: at,
    published_at: at,
  });
  return {
    tables: {
      rule_graphs: [
        row(1, "premium-mpillow", sizeGraph("shoulder_length_cm", SHOULDER_BANDS, "M")),
        row(2, "basic-mpillow", sizeGraph("shoulder_length_cm", SHOULDER_BANDS, "M")),
        row(3, "mbolster", sizeGraph("height_cm", HEIGHT_BANDS, "medium")),
        {
          ...row(4, "premium-mpillow", sizeGraph("shoulder_length_cm", SHOULDER_BANDS, "M")),
          version: null,
          status: "draft",
          published_at: null,
        },
      ],
    },
  };
}
