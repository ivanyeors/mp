"use client";

import dynamic from "next/dynamic";
import { toast } from "sonner";

import { holdCancelDraftKey, type HoldCancelDraft, type HoldCancelSurface } from "@/lib/configurator/hold-cancel-draft";
import { lateParts } from "@/lib/late-parts";

export const previewParts = lateParts(
  () => import("./preview-parts"),
  () => toast.error("Couldn't load the next step. Check your connection, then try again."),
);

export const PreviewPartsHint = dynamic(() => import("./preview-parts").then((m) => m.PreviewPartsHint));

export const AddonOptionList = previewParts.part("AddonOptionList");
export const AddonReviewNotice = previewParts.part("AddonReviewNotice");
export const SelectedAddonPreviews = previewParts.part("SelectedAddonPreviews");
export const CoBrandBanner = previewParts.part("CoBrandBanner");
export const ConfigImageUpload = previewParts.part("ConfigImageUpload");
export const FulfilmentChoice = previewParts.part("FulfilmentChoice");
export const PairedStepperBar = previewParts.part("PairedStepperBar");
export const PreviewContactFields = previewParts.part("PreviewContactFields");
export const BuyerEmailNote = previewParts.part("BuyerEmailNote");
export const ReviewCard = previewParts.part("ReviewCard");
export const ReviewNote = previewParts.part("ReviewNote");
export const StaffAssistPanel = previewParts.part("StaffAssistPanel");
export const DiscountedLinePrice = previewParts.part("DiscountedLinePrice");
export const CounterPayDialog = previewParts.part("CounterPayDialog");
export const RecommendationReveal = previewParts.part("RecommendationReveal");
export const TierSuggestion = previewParts.part("TierSuggestion");
export const UpsellCard = previewParts.part("UpsellCard");
export const CustomizationStepComponents = previewParts.part("CustomizationStepComponents");
export const NeckFillingAnswers = previewParts.part("NeckFillingAnswers");
export const NeckFillingReason = previewParts.part("NeckFillingReason");
export const XrayCrossSection = previewParts.part("XrayCrossSection");
export const XrayFrame = previewParts.part("XrayFrame");
export const XrayPackList = previewParts.part("XrayPackList");
export const XrayPillow = previewParts.part("XrayPillow");
export const XraySectionDock = previewParts.part("XraySectionDock");
export const addonDiscountsOf = previewParts.call("addonDiscountsOf");

const readStoredDraft = previewParts.call("readHoldCancelDraft");

export function hasHoldCancelDraft(surface: HoldCancelSurface): boolean {
  try {
    return Boolean(window.localStorage.getItem(holdCancelDraftKey(surface)));
  } catch {
    return false;
  }
}

if (["mp-full" as const, "mp-basic" as const].some(hasHoldCancelDraft)) previewParts.preload().catch(() => undefined);

export function readHoldCancelDraft(storage: Storage, surface: HoldCancelSurface): HoldCancelDraft | null {
  return hasHoldCancelDraft(surface) ? readStoredDraft(storage, surface) : null;
}

export const readPairedHandoff = previewParts.call("readPairedHandoff");
