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
export const BuyFlowBarTotal = previewParts.part("BuyFlowBarTotal");
export const BuyFlowChoice = previewParts.part("BuyFlowChoice");
export const BuyFlowInfoRow = previewParts.part("BuyFlowInfoRow");
export const BuyFlowNote = previewParts.part("BuyFlowNote");
export const BuyFlowSection = previewParts.part("BuyFlowSection");
export const BuyFlowSummary = previewParts.part("BuyFlowSummary");
export const BuyFlowSummaryRow = previewParts.part("BuyFlowSummaryRow");
export const CoBrandBanner = previewParts.part("CoBrandBanner");
export const ConfigImageUpload = previewParts.part("ConfigImageUpload");
export const FulfilmentChoice = previewParts.part("FulfilmentChoice");
export const PreviewContactFields = previewParts.part("PreviewContactFields");
export const BuyerEmailNote = previewParts.part("BuyerEmailNote");
export const StaffAssistBolsterPanel = previewParts.part("StaffAssistBolsterPanel");
export const CounterPayDialog = previewParts.part("CounterPayDialog");
export const RecommendationReveal = previewParts.part("RecommendationReveal");
export const CustomizationStepComponents = previewParts.part("CustomizationStepComponents");
export const MbolsterLearnMoreSheet = previewParts.part("MbolsterLearnMoreSheet");
export const XrayBolster = previewParts.part("XrayBolster");
export const XraySectionDock = previewParts.part("XraySectionDock");

const readStoredDraft = previewParts.call("readHoldCancelDraft");

export function hasHoldCancelDraft(surface: HoldCancelSurface): boolean {
  try {
    return Boolean(window.localStorage.getItem(holdCancelDraftKey(surface)));
  } catch {
    return false;
  }
}

if (hasHoldCancelDraft("mbolster")) previewParts.preload().catch(() => undefined);

export function readHoldCancelDraft(storage: Storage, surface: HoldCancelSurface): HoldCancelDraft | null {
  return hasHoldCancelDraft(surface) ? readStoredDraft(storage, surface) : null;
}

export const readPairedHandoff = previewParts.call("readPairedHandoff");
