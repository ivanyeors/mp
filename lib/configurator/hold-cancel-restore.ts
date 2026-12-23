import { isBolsterLength, parseAddonQuantities } from "@/lib/results/addons";
import { parseAddonDiscounts } from "@/lib/results/addon-discounts";
import { parsePillowAssistDraft } from "@/lib/configurator/staff-assist-draft";
import {
  holdCancelDraftKey,
  type HoldCancelDraft,
  type HoldCancelSurface,
  type HoldPrepSelections,
} from "@/lib/configurator/hold-cancel-draft";

export * from "@/lib/configurator/hold-cancel-draft";

export function parseHoldPrepSelections(raw: unknown): HoldPrepSelections | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const cover = s.selectedCover;
  const caseId = s.selectedCase;
  if (cover != null && typeof cover !== "number") return null;
  if (caseId != null && typeof caseId !== "number") return null;
  const addons = Array.isArray(s.selectedAddons)
    ? s.selectedAddons.filter((n): n is number => typeof n === "number")
    : [];
  const addr = s.holdAddress;
  if (!addr || typeof addr !== "object") return null;
  const a = addr as Record<string, unknown>;
  return {
    selectedCover: (cover as number | null) ?? null,
    selectedCase: (caseId as number | null) ?? null,
    selectedAddons: addons,
    addonQuantities: parseAddonQuantities(s.addonQuantities),
    addonDiscounts: parseAddonDiscounts(s.addonDiscounts),
    selectedShippingId: typeof s.selectedShippingId === "string" ? s.selectedShippingId : "",
    holdEmail: typeof s.holdEmail === "string" ? s.holdEmail : "",
    holdPhone: typeof s.holdPhone === "string" ? s.holdPhone : "",
    discoverySource: typeof s.discoverySource === "string" ? s.discoverySource : "",
    discoverySourceOther:
      typeof s.discoverySourceOther === "string" ? s.discoverySourceOther : "",
    notes: typeof s.notes === "string" ? s.notes : "",
    holdAddress: {
      recipient: typeof a.recipient === "string" ? a.recipient : "",
      line1: typeof a.line1 === "string" ? a.line1 : "",
      line2: typeof a.line2 === "string" ? a.line2 : "",
      city: typeof a.city === "string" ? a.city : "",
      postal_code: typeof a.postal_code === "string" ? a.postal_code : "",
      country: typeof a.country === "string" ? a.country : "SG",
    },
  };
}

export function parseHoldCancelDraft(raw: unknown): HoldCancelDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (d.v !== 1) return null;
  if (d.step !== "preview") return null;
  if (d.surface !== "mp-full" && d.surface !== "mp-basic" && d.surface !== "mbolster") {
    return null;
  }
  const selections = parseHoldPrepSelections(d.selections);
  if (!selections) return null;
  const staffAssist = parsePillowAssistDraft(d.staffAssist);
  return {
    v: 1,
    surface: d.surface,
    step: "preview",
    responseId: typeof d.responseId === "string" || d.responseId == null ? (d.responseId as string | null) : undefined,
    measurementUnit: d.measurementUnit === "cm" || d.measurementUnit === "in" ? d.measurementUnit : undefined,
    measurementData:
      d.measurementData && typeof d.measurementData === "object"
        ? (d.measurementData as Record<string, unknown>)
        : undefined,
    heightUnit: d.heightUnit === "cm" || d.heightUnit === "m" ? d.heightUnit : undefined,
    heightCm: typeof d.heightCm === "string" ? d.heightCm : undefined,
    sleepPosition:
      d.sleepPosition === "side" ||
      d.sleepPosition === "stomach" ||
      d.sleepPosition === "other" ||
      d.sleepPosition === null
        ? d.sleepPosition
        : undefined,
    ...(isBolsterLength(d.bolsterLength)
      ? { bolsterLength: d.bolsterLength }
      : {}),
    selections,
    ...(staffAssist ? { staffAssist } : {}),
  };
}

export function readHoldCancelDraft(
  storage: Pick<Storage, "getItem">,
  surface: HoldCancelSurface,
): HoldCancelDraft | null {
  try {
    const raw = storage.getItem(holdCancelDraftKey(surface));
    if (!raw) return null;
    return parseHoldCancelDraft(JSON.parse(raw));
  } catch {
    return null;
  }
}
