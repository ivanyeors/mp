import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  derivePackList,
  placementKind,
  rowsToPillowPlacements,
  SECTIONS,
  SUB_SECTIONS,
  validatePillowPlacements,
  type PillowPlacementRow,
  type SubSection,
} from "../spatial-fillings/core";
import { isSpatiallyAuthored } from "../spatial-fillings/authoring";
import { registryFromPayload, resolveItemDims, type DimensionOverridesPayload } from "../spatial-fillings/dimension-overrides";
import { PILLOW_SIZES } from "../spatial-fillings/dimensions";
import { fitPillow } from "../spatial-fillings/fit";

type Part = Partial<Record<SubSection, string[]>>;
type Recipe = { size: string; tier: "basic" | "premium"; counts: Record<string, number>; sides: Part; center: Part };
type NewItem = { name: string; size: string; alteration: string | null; base: string | null };

const root = path.resolve(import.meta.dirname, "../..");
const sql = readFileSync(path.join(root, "supabase/migrations/20261222100000_material_chart_default_fillings.sql"), "utf8");
const block = sql.match(/\$chart\$\n([\s\S]*?)\$chart\$;/);
assert.ok(block, "the migration holds a $chart$ block");
const chart = JSON.parse(block[1]) as { newItems: NewItem[]; recipes: Recipe[] };

const liveDimensionsOn20261222: DimensionOverridesPayload = {
  pouches: [
    ["6d/s", 60], ["6d/m", 75], ["6d/l", 75], ["6d/corner/s", 60], ["6d/folded/s", 60], ["6d+/s", 60], ["6d+/l", 75],
  ].map(([key, thickness]) => {
    const plus = String(key).startsWith("6d+");
    return {
      key: String(key),
      width_mm: plus ? 200 : 190,
      length_mm: plus ? 150 : 140,
      thickness_mm: Number(thickness),
      min_thickness_mm: plus ? 30 : 25,
      min_width_mm: plus ? 170 : 160,
      orientation: "across" as const,
      updated_at: "2026-10-17",
    };
  }),
  neck: [
    { size: "XS", width_mm: 300, length_mm: 120, thickness_mm: 120, min_thickness_mm: 60 },
    { size: "S", width_mm: 300, length_mm: 120, thickness_mm: 120, min_thickness_mm: 60 },
    { size: "M", width_mm: 400, length_mm: 140, thickness_mm: 140, min_thickness_mm: 70 },
    { size: "L", width_mm: 500, length_mm: 140, thickness_mm: 140, min_thickness_mm: 80 },
  ],
  loftAllowance: "20",
  softBody: null,
};
const registry = registryFromPayload(liveDimensionsOn20261222);

const labels = [...new Set(chart.recipes.flatMap((r) => Object.keys(r.counts)))].sort();
const items = labels.map((label, i) => {
  const at = label.lastIndexOf(" ");
  const name = label.slice(0, at);
  return { id: i + 1, label, name, size: label.slice(at + 1), category: name === "Cervical Neck Support" ? "accessories" : "filling" };
});
const idOf = (label: string) => {
  const item = items.find((i) => i.label === label);
  assert.ok(item, `${label} is laid out but is in no recipe's counts`);
  return item.id;
};
const kinds = new Map(items.map((i) => [i.id, placementKind(i)]));

const asConfigurePage = resolveItemDims(items, registry);
const unmeasuredAsTheirBase = resolveItemDims(
  items.map((i) => {
    if (i.name === "7D") return { ...i, name: "6D+", size: "L" };
    const base = chart.newItems.find((n) => n.name === i.name && n.size === i.size)?.base;
    return base ? { ...i, name: base } : i;
  }),
  registry,
);

const cards = chart.recipes.map((r) => `${r.size} ${r.tier}`).sort();
assert.deepEqual(cards, PILLOW_SIZES.flatMap((s) => [`${s} basic`, `${s} premium`]).sort(), "one recipe per card");

for (const { size, tier, counts, sides, center } of chart.recipes) {
  const card = `${size} ${tier}`;
  const rows: PillowPlacementRow[] = SECTIONS.flatMap((section) =>
    SUB_SECTIONS.flatMap((sub) =>
      ((section === "center" ? center : sides)[sub] ?? []).map((label, i, all) => ({
        section,
        sub_section: sub,
        slot: i + 1,
        item_id: idOf(label),
        row_index: all.length > 1 ? i : null,
      })),
    ),
  );
  const placements = rowsToPillowPlacements(rows);

  assert.deepEqual(
    derivePackList(rows, []),
    Object.entries(counts).map(([label, count]) => ({ item_id: idOf(label), count })).sort((a, b) => a.item_id - b.item_id),
    `${card}: the layout holds the chart's pieces`,
  );
  const necks = Object.entries(counts).filter(([label]) => label.startsWith("Cervical"));
  const neckSize = size === "XL" ? "L" : size;
  assert.deepEqual(necks, tier === "premium" ? [[`Cervical Neck Support ${neckSize}`, 1]] : [], `${card}: neck support`);

  assert.deepEqual(validatePillowPlacements(placements, kinds, { tier }), { ok: true }, `${card}: the Configure page would save it`);
  assert.ok(isSpatiallyAuthored(placements), `${card}: Spatially authored`);
  const side = (s: string) => rows.filter((r) => r.section === s).map((r) => ({ ...r, section: "" }));
  assert.deepEqual(side("left"), side("right"), `${card}: left and right are identical`);

  const cells = [];
  for (const [reading, dims] of [["page", asConfigurePage], ["base", unmeasuredAsTheirBase]] as const) {
    const fit = fitPillow(placements, { size, dims, loftAllowance: registry.loftAllowance });
    for (const c of fit.cells) {
      if (reading === "page") cells.push(`${c.section}/${c.subSection} ${c.status} ${Math.round(c.loftMm)} of ${Math.round(c.maxLoftMm)} mm`);
      for (const l of c.layers.filter((l) => l.status === "over")) {
        assert.ok(l.pieces.every((p) => kinds.get(p.itemId) === "neck_support"), `${card} ${c.section}/${c.subSection}: Layer ${l.depth + 1} is too wide; only a neck support may be, no Section is wide enough for one (${reading})`);
      }
      assert.ok(c.minLoftMm <= c.maxLoftMm, `${card} ${c.section}/${c.subSection}: ${c.minLoftMm} mm squeezed, holds ${c.maxLoftMm} mm (${reading})`);
    }
  }
  console.log(`${card}\n  ${cells.join("\n  ")}`);
}
console.log("material-chart.check: ok");
