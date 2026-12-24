import { copyMoney } from "@/lib/pricing/service-copy";
import { readHomeVisitFee } from "@/lib/pricing/service-prices";
import { supabaseAdmin } from "@/lib/supabase/server";
import { saveBriefly } from "@/lib/supabase/tagged-fetch";
import type { HomeVisitBooking } from "./home-visit";
import { DEFAULT_APPOINTMENT_SETTINGS } from "./settings";
import { getAppointmentSettings } from "./settings-store";

export type HomeVisitOffer = {
  enabled: boolean;
  visitMinutes: number;
  extraPersonMinutes: number;
  leadDays: number;
};

export async function loadHomeVisitOffer(): Promise<HomeVisitOffer> {
  const read = await getAppointmentSettings().catch(async (e) => {
    console.error("[appointments/home-visit-offer]", e instanceof Error ? e.message : e);
    await saveBriefly();
    return null;
  });
  const settings = read ?? DEFAULT_APPOINTMENT_SETTINGS;
  return {
    enabled: read?.homeVisitsEnabled ?? false,
    visitMinutes: settings.homeVisitMinutes,
    extraPersonMinutes: settings.homeVisitExtraPersonMinutes,
    leadDays: settings.homeVisitLeadDays,
  };
}

export async function loadHomeVisitBooking(): Promise<HomeVisitBooking | null> {
  const settings = await getAppointmentSettings().catch(() => null);
  if (!settings?.homeVisitsEnabled) return null;
  const fee = await readHomeVisitFee(supabaseAdmin());
  return {
    homeVisitMinutes: settings.homeVisitMinutes,
    homeVisitExtraPersonMinutes: settings.homeVisitExtraPersonMinutes,
    homeVisitExcludedSectors: settings.homeVisitExcludedSectors,
    leadDays: settings.homeVisitLeadDays,
    feeLabel: fee ? copyMoney(fee) : null,
    ...(fee === null ? { feeUnread: true } : {}),
  };
}
