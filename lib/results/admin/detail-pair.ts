import { bolsterSizeToLength, parseRecommendationRecord, plainLanguageWhy } from "@/lib/rules-engine";
import { isMbolsterResult } from "@/lib/results/product-kind";

export type BolsterAnswers = {
  height_cm: number | null;
  sleep_position: string | null;
  band: string | null;
  length: string | null;
  basis: string | null;
};

export type PairedMbolsterSummary = {
  role: "companion";
  id: string;
  status: string | null;
  height_cm: number | null;
  length: string | null;
  length_assigned: boolean;
  case_name: string | null;
  filling_template: string | null;
  pieces: number;
};

export type PairedMpillowSummary = {
  role: "anchor";
  id: string;
  status: string | null;
  tier: string | null;
  size: string | null;
  answers: Record<string, unknown>;
};

export type PairedSummary = PairedMbolsterSummary | PairedMpillowSummary;

export function storedHeightCm(data: unknown): number | null {
  const stored = data as { height_cm?: unknown; height?: unknown } | null;
  const raw = stored?.height_cm ?? stored?.height;
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function bolsterAnswersOf(row: {
  data?: unknown;
  recommendation_record?: unknown;
  suggested_length?: string | null;
}): BolsterAnswers {
  const data = (row.data ?? {}) as Record<string, unknown>;
  const sleep = typeof data.sleep_position === "string" && data.sleep_position.trim() ? data.sleep_position : null;
  const record = parseRecommendationRecord(row.recommendation_record ?? null);
  const bandStep = record?.trace?.find((s) => s.detail?.startsWith("band:"));
  const orderedSize =
    typeof data.online_recommended_size === "string" && data.online_recommended_size
      ? String(bolsterSizeToLength(data.online_recommended_size))
      : null;
  return {
    height_cm: storedHeightCm(data),
    sleep_position: sleep,
    band: bandStep?.detail ? bandStep.detail.slice("band:".length) : null,
    length: row.suggested_length ?? (record?.size ? String(record.size) : orderedSize),
    basis: record?.size ? plainLanguageWhy(record, { sleep_position: sleep }) : null,
  };
}

export function productBadge(row: {
  product_type?: string | null;
  source?: string | null;
  assigned_tier?: string | null;
  suggested_tier?: string | null;
}): string {
  if (isMbolsterResult(row)) return "Mbolster";
  const tier = row.assigned_tier ?? row.suggested_tier;
  if (tier === "premium") return "Mpillow Premium";
  if (tier === "basic") return "Mpillow Basic";
  return "Mpillow";
}

export function resultBreadcrumbName(
  ownName: string,
  paired: PairedSummary | null,
  orderNumber: string | null,
): string | null {
  const anchorName = paired?.role === "anchor" ? paired.answers.name : null;
  const pairedName = typeof anchorName === "string" ? anchorName.trim() : "";
  return ownName.trim() || pairedName || orderNumber || null;
}
