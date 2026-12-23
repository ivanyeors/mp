import type { BuildLine, BuildLineRole } from "@/lib/build-assembly";
import type { PriceResultOutput } from "@/lib/result-pricing";
import type { ServiceLine } from "@/lib/pricing/service-lines";
import { madeOf, type BolsterPlacementRow, type PillowPlacementRow } from "@/lib/spatial-fillings/core";

export type NamedBuildLine = BuildLine & { name: string };

export type SnapshotServiceLine = Pick<ServiceLine, "key" | "label" | "msrp">;

export type ResultOrderBuildSnapshot = {
  result_id: string;
  product_type: "pillow" | "bolster";
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  filling_template_id: number | null;
  filling_template_name: string | null;
  filling_placements?: Array<PillowPlacementRow | BolsterPlacementRow>;
  preference_lines: NamedBuildLine[];
  addon_lines: NamedBuildLine[];
  build_lines: NamedBuildLine[];
  pricing: PriceResultOutput;
  service_lines?: SnapshotServiceLine[];
};

const ROLE_LABELS: Record<BuildLineRole, string> = {
  composed: "Composed sellable",
  filling: "Filling Template",
  preference: "Preferences",
  addon: "Add-ons",
};

export function buildLineRoleLabel(role: BuildLineRole): string {
  return ROLE_LABELS[role] ?? role;
}

export function isResultOrderBuildSnapshot(
  value: unknown,
): value is ResultOrderBuildSnapshot {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.result_id === "string" &&
    (s.product_type === "pillow" || s.product_type === "bolster") &&
    Array.isArray(s.build_lines)
  );
}

export function buildResultOrderSnapshot(input: {
  resultId: string;
  productType: "pillow" | "bolster";
  assignedSize: string | null;
  assignedTier: string | null;
  assignedLength: string | null;
  fillingTemplateId: number | null;
  fillingTemplateName: string | null;
  fillingPlacements?: Array<PillowPlacementRow | BolsterPlacementRow>;
  buildLines: BuildLine[];
  nameByItem: Map<number, string>;
  pricing: PriceResultOutput;
  serviceLines?: ServiceLine[];
}): ResultOrderBuildSnapshot {
  const named = (line: BuildLine): NamedBuildLine => ({
    item_id: line.item_id,
    ...madeOf(line),
    quantity: line.quantity,
    role: line.role,
    ...(line.category === undefined ? {} : { category: line.category }),
    ...(line.made_of_name === undefined ? {} : { made_of_name: line.made_of_name }),
    ...(line.discount ? { discount: line.discount } : {}),
    name: line.name ?? input.nameByItem.get(line.item_id) ?? `Item #${line.item_id}`,
  });
  const build_lines = input.buildLines.map(named);
  return {
    result_id: input.resultId,
    product_type: input.productType,
    assigned_size: input.assignedSize,
    assigned_tier: input.assignedTier,
    assigned_length: input.assignedLength,
    filling_template_id: input.fillingTemplateId,
    filling_template_name: input.fillingTemplateName,
    ...(input.fillingPlacements?.length ? { filling_placements: input.fillingPlacements } : {}),
    preference_lines: build_lines.filter((l) => l.role === "preference"),
    addon_lines: build_lines.filter((l) => l.role === "addon"),
    build_lines,
    pricing: input.pricing,
    ...(input.serviceLines?.length
      ? { service_lines: input.serviceLines.map((l) => ({ key: l.key, label: l.label, msrp: l.msrp })) }
      : {}),
  };
}

export function groupBuildLinesByRole(
  lines: NamedBuildLine[],
): Array<{ role: BuildLineRole; label: string; lines: NamedBuildLine[] }> {
  const order: BuildLineRole[] = ["composed", "filling", "preference", "addon"];
  return order
    .map((role) => ({
      role,
      label: buildLineRoleLabel(role),
      lines: lines.filter((l) => l.role === role),
    }))
    .filter((g) => g.lines.length > 0);
}
