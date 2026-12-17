import { isCompanion } from "@/lib/results/paired-build";
import { productLabel } from "@/lib/results/queue-pairs";

export type OrderResultSpec = {
  id: string;
  status: string | null;
  product_type: string | null;
  source: string | null;
  paired_build_id: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
};

export const ORDER_RESULT_SPEC_COLUMNS =
  "id, status, product_type, source, paired_build_id, assigned_size, assigned_tier, assigned_length, suggested_size, suggested_tier, suggested_length" as const;

const ENDED = new Set(["declined", "expired", "cancelled"]);

const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

function oneBuild(result: OrderResultSpec): string | null {
  if (productLabel(result) === "Mbolster") {
    const length = result.assigned_length ?? result.suggested_length;
    return length ? `Mbolster, ${length} length` : null;
  }
  const tier = result.assigned_tier ?? result.suggested_tier;
  const size = result.assigned_size ?? result.suggested_size;
  if (!tier && !size) return null;
  const name = tier ? `Mpillow ${capitalise(tier)}` : "Mpillow";
  return size ? `${name}, size ${size}` : name;
}

export function orderBuildSpec(results: ReadonlyArray<OrderResultSpec> | null | undefined): string | null {
  const live = (results ?? []).filter((r) => !ENDED.has(r.status ?? ""));
  const ordered = [...live].sort((a, b) => Number(isCompanion(a)) - Number(isCompanion(b)) || a.id.localeCompare(b.id));
  const builds = ordered.map(oneBuild).filter((spec): spec is string => spec !== null);
  return builds.length > 0 ? builds.join(" + ") : null;
}
