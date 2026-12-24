import type { BolsterLength } from "@/lib/results/addons";
import type { LineDiscount } from "@/lib/staff-orders/shared";
import type { PillowAssistDraft } from "@/lib/configurator/staff-assist-draft";

export type HoldPrepAddress = {
  recipient: string;
  line1: string;
  line2: string;
  city: string;
  postal_code: string;
  country: string;
};

export type HoldPrepSelections = {
  selectedCover: number | null;
  selectedCase: number | null;
  selectedAddons: number[];
  addonQuantities?: Record<number, number>;
  addonDiscounts?: Record<number, LineDiscount>;
  selectedShippingId: string;
  holdEmail: string;
  holdPhone: string;
  discoverySource: string;
  discoverySourceOther: string;
  notes: string;
  holdAddress: HoldPrepAddress;
};

export type HoldCancelSurface = "mp-full" | "mp-basic" | "mbolster";

export type HoldCancelDraft = {
  v: 1;
  surface: HoldCancelSurface;
  step: "preview";
  responseId?: string | null;
  measurementUnit?: "cm" | "in";
  measurementData?: Record<string, unknown>;
  heightUnit?: "cm" | "m" | "in";
  heightCm?: string;
  sleepPosition?: "side" | "stomach" | "other" | null;
  bolsterLength?: BolsterLength;
  selections: HoldPrepSelections;
  staffAssist?: PillowAssistDraft;
};

export function holdCancelDraftKey(surface: HoldCancelSurface): string {
  return `mp_hold_cancel_${surface}_v1`;
}

export function isHoldCancelledQuery(search: string): boolean {
  const q = search.startsWith("?") ? search.slice(1) : search;
  return new URLSearchParams(q).get("hold_cancelled") === "1";
}

export function stripHoldCancelledFromSearch(search: string): string {
  const q = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(q);
  params.delete("hold_cancelled");
  const next = params.toString();
  return next ? `?${next}` : "";
}

export type SessionCheck = { id: string | null; kept: boolean };

export function shouldRestorePreview(opts: {
  holdCancelled: boolean;
  draftStep: string | null | undefined;
  draftResponseId: string | null | undefined;
  session: SessionCheck;
}): boolean {
  if (opts.holdCancelled) return true;
  return (
    opts.draftStep === "preview" &&
    opts.session.kept &&
    opts.session.id != null &&
    opts.draftResponseId === opts.session.id
  );
}

export function writeHoldCancelDraft(
  storage: Pick<Storage, "setItem">,
  draft: HoldCancelDraft,
): void {
  storage.setItem(holdCancelDraftKey(draft.surface), JSON.stringify(draft));
}

export function resultOfHoldCancelDraft(storage: Pick<Storage, "getItem">, surface: HoldCancelSurface): string | null {
  try {
    const id: unknown = JSON.parse(storage.getItem(holdCancelDraftKey(surface)) ?? "null")?.responseId;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

export function clearHoldCancelDraft(
  storage: Pick<Storage, "removeItem">,
  surface: HoldCancelSurface,
): void {
  storage.removeItem(holdCancelDraftKey(surface));
}

export const HOLD_CANCELLED_NOTICE = {
  title: "Payment cancelled",
  description: "Your choices are still here — you can try again when ready.",
} as const;
