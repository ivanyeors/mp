// Scenario "bolster-bands-typed-in-cm": the Mbolster draft's height bands were
// typed as centimetres (1, 100, 165, 200) into the inch fields, so they are
// stored as 2.54–508 cm and every real height lands on "short". The band editor
// warns and Publish is refused. Shoot /settings/product-builder/rules-engine/mbolster
// and click the Range node. Template ids are made up.

const inCm = (inches) => Math.round(inches * 2.54 * 100) / 100;

const BANDS = [
  { id: "b-short", label: "short", minCm: inCm(1), maxCm: inCm(100) },
  { id: "b-medium", label: "medium", minCm: inCm(100), maxCm: inCm(165) },
  { id: "b-long", label: "long", minCm: inCm(165), maxCm: inCm(200) },
];

function draftGraph() {
  const nodes = [
    { id: "in-height", type: "input", inputKey: "height_cm", position: { x: 0, y: 80 } },
    { id: "rng-height", type: "range", inputKey: "height_cm", bands: BANDS, position: { x: 220, y: 60 } },
    { id: "fb", type: "fallback", size: "medium", templateId: "901", position: { x: 220, y: 300 } },
  ];
  const edges = [{ id: "e-in-h", source: "in-height", target: "rng-height" }];
  BANDS.forEach((band, i) => {
    const y = i * 90;
    nodes.push(
      { id: `sz-${band.label}`, type: "size-output", size: band.label, position: { x: 460, y } },
      {
        id: `tpl-${band.label}`,
        type: "template-output",
        size: band.label,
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

export default function ruleBandUnits({ scenario, now }) {
  if (scenario !== "bolster-bands-typed-in-cm") return {};
  const at = new Date(now.getTime() - 3_600_000).toISOString();
  return {
    tables: {
      rule_graphs: [
        {
          id: "00000000-0000-4000-b960-000000000001",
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
