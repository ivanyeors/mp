import { DEFAULT_APPOINTMENT_SETTINGS } from "./settings";
import { getAppointmentSettings } from "./settings-store";

export type HomeVisitOffer = {
  enabled: boolean;
  visitMinutes: number;
  extraPersonMinutes: number;
  leadDays: number;
};

export async function loadHomeVisitOffer(): Promise<HomeVisitOffer> {
  const read = await getAppointmentSettings().catch((e) => {
    console.error("[appointments/home-visit-offer]", e instanceof Error ? e.message : e);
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
