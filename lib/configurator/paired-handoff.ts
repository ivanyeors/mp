import type { BolsterLength } from "@/lib/results/addons";
import type { AddonLine } from "@/lib/results/addon-discount-lines";
import type { LineDiscount } from "@/lib/staff-orders/shared";
import { parseRecommendationRecord } from "@/lib/rules-engine/recommendation-record";
import { withJourneyOnAccept, withJourneyOnDecline } from "@/lib/rules-engine/journey";
import type { RuleFlow } from "@/lib/rules-engine/types";
import type { BolsterAssistDraft } from "@/lib/configurator/staff-assist-draft";

export const PAIRED_HANDOFF_KEY = "mp_paired_build_handoff";

export const PAIRED_MBOLSTER_PATH = "/mbolster-config?paired=1";

export type BolsterSleepPosition = "side" | "stomach" | "other";

export type PairedBolster = {
  responseId: string;
  suggestedLength: string;
  measurements: { height_cm: number; sleep_position: BolsterSleepPosition };
  preferenceLines: Array<{ item_id: number; quantity: number; category: "case" }>;
  addonLines: AddonLine[];
  recommendationRecord?: Record<string, unknown>;
  assistFilling?: { placements: unknown[]; templateId: number | null };
};

export type PairedBolsterSummary = {
  label: string;
  lines: string[];
  ballpark: number | null;
  lineDiscounts?: number;
  currency: string;
};

export type PairedPillowSummary = {
  label: string;
  ballpark: number | null;
  currency: string;
  goods?: number | null;
  lineDiscounts?: number;
  services?: Array<{ label: string; amount: number }>;
};

export type PairedBolsterAnswers = {
  heightUnit?: string;
  heightCm?: string;
  length?: BolsterLength;
  caseId?: number | null;
  addonIds?: number[];
  addonQuantities?: Record<number, number>;
  addonDiscounts?: Record<number, LineDiscount>;
  assist?: BolsterAssistDraft;
};

export type PairedChoice =
  | { bolster: PairedBolster; summary: PairedBolsterSummary }
  | { bolster: null };

export type PairedHandoff = {
  v: 2;
  anchorId: string;
  companionId: string;
  sleepPosition: BolsterSleepPosition;
  reason: string;
  configPath: string;
  pillow: PairedPillowSummary;
  bolster?: PairedBolsterAnswers;
  choice?: PairedChoice;
};

export function runsPairedStepper(opts: {
  routeTarget: RuleFlow | null | undefined;
  assisted: boolean;
  partnerAssisted: boolean;
  reopened: boolean;
}): boolean {
  return opts.routeTarget === "mbolster" && !opts.assisted && !opts.partnerAssisted && !opts.reopened;
}

export function bolsterSleepPosition(pillow: string): BolsterSleepPosition {
  if (pillow === "side") return "side";
  if (pillow === "stomach") return "stomach";
  return "other";
}

export function pairedDetailsPath(configPath: string): string {
  return `${configPath}?paired=details`;
}

export function opensPairedBolster(search: string): boolean {
  return new URLSearchParams(search).get("paired") === "1";
}

export function opensPairedDetails(search: string): boolean {
  return new URLSearchParams(search).get("paired") === "details";
}

export function pairedPillowRows(
  pillow: PairedPillowSummary,
): Array<{ key: string; label: string; amount: number | null }> {
  const listed = pillow.ballpark == null ? null : pillow.ballpark + (pillow.lineDiscounts ?? 0);
  const whole = [{ key: "pillow", label: pillow.label, amount: listed }];
  const services = pillow.services ?? [];
  if (listed == null || pillow.goods == null || services.length === 0) return whole;
  const sum = services.reduce((s, l) => s + l.amount, pillow.goods);
  if (Math.abs(sum - listed) >= 0.005) return whole;
  return [
    { key: "pillow", label: pillow.label, amount: pillow.goods },
    ...services.map((s, i) => ({ key: `service-${i}`, label: s.label, amount: s.amount })),
  ];
}

export function writePairedHandoff(storage: Pick<Storage, "setItem">, handoff: PairedHandoff): void {
  storage.setItem(PAIRED_HANDOFF_KEY, JSON.stringify(handoff));
}

export function clearPairedHandoff(storage: Pick<Storage, "removeItem">): void {
  storage.removeItem(PAIRED_HANDOFF_KEY);
}

export function reanchorPairedHandoff(
  handoff: PairedHandoff,
  anchorId: string,
  mintId: () => string,
): PairedHandoff {
  if (handoff.anchorId === anchorId) return handoff;
  const companionId = mintId();
  const choice = handoff.choice?.bolster
    ? { ...handoff.choice, bolster: { ...handoff.choice.bolster, responseId: companionId } }
    : handoff.choice;
  const moved: PairedHandoff = { ...handoff, anchorId, companionId, ...(choice ? { choice } : {}) };
  delete moved.bolster;
  return moved;
}

export function pairedHoldBody(
  pillowHold: Record<string, unknown>,
  bolster: PairedBolster | null,
): Record<string, unknown> {
  const record = parseRecommendationRecord(pillowHold.recommendationRecord ?? null);
  const journey = record?.flowRoute
    ? bolster
      ? withJourneyOnAccept(record, "mbolster")
      : withJourneyOnDecline(record)
    : record;
  return {
    ...pillowHold,
    ...(journey ? { recommendationRecord: journey } : {}),
    ...(bolster ? { pairedBolster: bolster } : {}),
  };
}
