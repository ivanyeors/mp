import { isBolsterLength, parseAddonQuantities } from "@/lib/results/addons";
import { parseAddonDiscounts } from "@/lib/results/addon-discounts";
import { parseBolsterAssistDraft } from "@/lib/configurator/staff-assist-draft";
import {
  PAIRED_HANDOFF_KEY,
  type PairedBolster,
  type PairedBolsterAnswers,
  type PairedBolsterSummary,
  type PairedChoice,
  type PairedHandoff,
  type PairedPillowSummary,
} from "@/lib/configurator/paired-handoff";

export * from "@/lib/configurator/paired-handoff";

function parsePairedChoice(raw: unknown, companionId: string): PairedChoice | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const c = raw as { bolster?: unknown; summary?: unknown };
  if (c.bolster === null) return { bolster: null };
  const b = c.bolster as Partial<PairedBolster> | undefined;
  if (!b || typeof b !== "object" || b.responseId !== companionId) return undefined;
  if (typeof b.suggestedLength !== "string" || !b.measurements) return undefined;
  if (!Array.isArray(b.preferenceLines) || !Array.isArray(b.addonLines)) return undefined;
  const s = (c.summary ?? {}) as Partial<PairedBolsterSummary>;
  return {
    bolster: b as PairedBolster,
    summary: {
      label: typeof s.label === "string" ? s.label : "Mbolster",
      lines: Array.isArray(s.lines) ? s.lines.filter((l): l is string => typeof l === "string") : [],
      ballpark: typeof s.ballpark === "number" ? s.ballpark : null,
      ...(isAmount(s.lineDiscounts) ? { lineDiscounts: s.lineDiscounts } : {}),
      currency: typeof s.currency === "string" ? s.currency : "SGD",
    },
  };
}

function parseBolsterAnswers(raw: object): PairedBolsterAnswers {
  const { assist, length, ...answers } = raw as PairedBolsterAnswers;
  const parsed = parseBolsterAssistDraft(assist);
  return {
    ...answers,
    ...(isBolsterLength(length) ? { length } : {}),
    ...(answers.addonQuantities ? { addonQuantities: parseAddonQuantities(answers.addonQuantities) } : {}),
    ...(answers.addonDiscounts ? { addonDiscounts: parseAddonDiscounts(answers.addonDiscounts) } : {}),
    ...(parsed ? { assist: parsed } : {}),
  };
}

const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function parsePairedPillow(raw: Partial<PairedPillowSummary> | undefined): PairedPillowSummary {
  const pillow: PairedPillowSummary = {
    label: typeof raw?.label === "string" ? raw.label : "Mpillow",
    ballpark: isAmount(raw?.ballpark) ? raw.ballpark : null,
    currency: typeof raw?.currency === "string" ? raw.currency : "SGD",
  };
  if (isAmount(raw?.goods)) pillow.goods = raw.goods;
  if (isAmount(raw?.lineDiscounts)) pillow.lineDiscounts = raw.lineDiscounts;
  if (Array.isArray(raw?.services)) {
    pillow.services = raw.services.filter(
      (s): s is { label: string; amount: number } =>
        Boolean(s) && typeof s.label === "string" && isAmount(s.amount),
    );
  }
  return pillow;
}

export function parsePairedHandoff(raw: unknown): PairedHandoff | null {
  if (!raw || typeof raw !== "object") return null;
  const h = raw as Partial<PairedHandoff>;
  if (h.v !== 2) return null;
  if (typeof h.anchorId !== "string" || !h.anchorId) return null;
  if (typeof h.companionId !== "string" || !h.companionId) return null;
  if (typeof h.configPath !== "string" || !h.configPath.startsWith("/")) return null;
  if (h.sleepPosition !== "side" && h.sleepPosition !== "stomach" && h.sleepPosition !== "other") {
    return null;
  }
  const choice = parsePairedChoice(h.choice, h.companionId);
  return {
    v: 2,
    anchorId: h.anchorId,
    companionId: h.companionId,
    sleepPosition: h.sleepPosition,
    reason: typeof h.reason === "string" ? h.reason : "",
    configPath: h.configPath,
    pillow: parsePairedPillow(h.pillow),
    ...(h.bolster && typeof h.bolster === "object" ? { bolster: parseBolsterAnswers(h.bolster) } : {}),
    ...(choice ? { choice } : {}),
  };
}

export function readPairedHandoff(storage: Pick<Storage, "getItem">): PairedHandoff | null {
  try {
    const raw = storage.getItem(PAIRED_HANDOFF_KEY);
    return raw ? parsePairedHandoff(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
