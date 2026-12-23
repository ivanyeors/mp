import { loadHomeVisitOffer } from "@/lib/appointments/home-visit-offer";
import { getPageFaq } from "@/lib/page-faq";
import { HOME_FITTING_FAQ_SURFACE, type FaqPageSet } from "@/lib/page-faq/types";
import { loadServiceCopyValues, type ServiceCopyValues } from "@/lib/pricing/service-copy";
import { loadHomeVisitFee } from "@/lib/pricing/service-prices";
import { supabaseAdmin } from "@/lib/supabase/server";

import type { HomeFittingTerms } from "./terms";

export type HomeFittingOffer = { enabled: boolean; terms: HomeFittingTerms };

export type HomeFittingSectionData = HomeFittingOffer & {
  faq: FaqPageSet | null;
  serviceCopy: ServiceCopyValues | null;
};

export async function loadHomeFittingOffer(): Promise<HomeFittingOffer> {
  const [{ enabled, visitMinutes, extraPersonMinutes, leadDays }, fee] = await Promise.all([
    loadHomeVisitOffer(),
    loadHomeVisitFee(supabaseAdmin()),
  ]);
  return { enabled, terms: { fee, visitMinutes, extraPersonMinutes, leadDays } };
}

export function loadHomeFittingFaq(): Promise<FaqPageSet | null> {
  return getPageFaq(HOME_FITTING_FAQ_SURFACE).catch((e: unknown) => {
    console.error("[home-fitting] FAQ read failed", e instanceof Error ? e.message : e);
    return null;
  });
}

export async function loadHomeFittingSectionData(): Promise<HomeFittingSectionData> {
  const offer = await loadHomeFittingOffer();
  if (!offer.enabled) return { ...offer, faq: null, serviceCopy: null };
  const [faq, serviceCopy] = await Promise.all([loadHomeFittingFaq(), loadServiceCopyValues(supabaseAdmin())]);
  return { ...offer, faq, serviceCopy };
}
