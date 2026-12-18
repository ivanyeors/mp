import { getAppointmentSettings } from "@/lib/appointments/settings-store";
import { teamHours, type TeamNow } from "./team-hours";

export async function teamNow(now: Date = new Date()): Promise<TeamNow | null> {
  try {
    const settings = await getAppointmentSettings();
    return teamHours(settings.availability, now, settings.blockedRanges);
  } catch (err) {
    console.error("[support/chat] team hours unavailable:", err);
    return null;
  }
}
