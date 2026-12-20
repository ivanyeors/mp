// Scenario "bolster-no-fallback": the Mbolster draft has had its Fallback
// deleted, so Publish is blocked by a problem on no node, and one Template is
// wired after the wrong Size, so a node-level problem shows beside it. Shoot
// /settings/product-builder/rules-engine/mbolster with --click "Publish".
// Template ids and bands are made up.

const BANDS = [
  { id: "b-short", label: "short", minCm: 120, maxCm: 150 },
  { id: "b-medium", label: "medium", minCm: 150, maxCm: 180 },
  { id: "b-long", label: "long", minCm: 180, maxCm: 210 },
];

function draftGraph() {
  const nodes = [
    { id: "in-height", type: "input", inputKey: "height_cm", position: { x: 0, y: 80 } },
    { id: "rng-height", type: "range", inputKey: "height_cm", bands: BANDS, position: { x: 220, y: 60 } },
  ];
  const edges = [{ id: "e-in-h", source: "in-height", target: "rng-height" }];
  BANDS.forEach((band, i) => {
    const y = i * 90;
    nodes.push(
      { id: `sz-${band.label}`, type: "size-output", size: band.label, position: { x: 460, y } },
      {
        id: `tpl-${band.label}`,
        type: "template-output",
        size: band.label === "medium" ? "long" : band.label,
        templateId: `90${i}`,
        position: { x: 700, y },
      },
    );
    edges.push(
      { id: `e-h-${band.label}`, source: "rng-height", target: `sz-${band.label}`, handle: band.id },
      { id: `e-tpl-${band.label}`, source: `sz-${band.label}`, target: `tpl-${band.label}` },
    );
  });
  return { nodes, edges };
}

export default function rulePublishBlocked({ scenario, now }) {
  if (scenario !== "bolster-no-fallback") return {};
  const at = new Date(now.getTime() - 3_600_000).toISOString();
  return {
    tables: {
      rule_graphs: [
        {
          id: "00000000-0000-4000-b950-000000000001",
          flow: "mbolster",
          version: null,
          status: "draft",
          graph: draftGraph(),
          created_at: at,
          updated_at: at,
          published_at: null,
        },
      ],
    },
  };
}
