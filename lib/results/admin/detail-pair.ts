import { parseRecommendationRecord, plainLanguageWhy } from "@/lib/rules-engine";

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
  const raw = (data as { height_cm?: unknown } | null)?.height_cm;
  if (raw == null || raw === "") return null;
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
  return {
    height_cm: storedHeightCm(data),
    sleep_position: sleep,
    band: bandStep?.detail ? bandStep.detail.slice("band:".length) : null,
    length: row.suggested_length ?? (record?.size ? String(record.size) : null),
    basis: record?.size ? plainLanguageWhy(record, { sleep_position: sleep }) : null,
  };
}

export function productBadge(row: {
  product_type?: string | null;
  assigned_tier?: string | null;
  suggested_tier?: string | null;
}): string {
  if (row.product_type === "bolster") return "Mbolster";
  const tier = row.assigned_tier ?? row.suggested_tier;
  if (tier === "premium") return "Mpillow Premium";
  if (tier === "basic") return "Mpillow Basic";
  return "Mpillow";
}

export function isPairCompanion(row: { id: string; paired_build_id?: string | null }): boolean {
  return row.paired_build_id != null && row.paired_build_id !== row.id;
}

export function measurementsSaveBody<D>(
  row: { id: string; paired_build_id?: string | null; data?: unknown },
  draft: D,
  ownAnswers: (data: unknown) => D,
): { id: string; data: D } {
  return { id: row.id, data: isPairCompanion(row) ? ownAnswers(row.data ?? null) : draft };
}
