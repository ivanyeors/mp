import type { AppointmentSettings } from "./settings";

export type VisitKind = "studio" | "home";

export const HOME_VISIT_PROP = "mpVisit";

export const HOME_VISIT_VALUE = "home";

export const HOME_VISIT_PLACE_LABEL = "Home visit";

export const HOME_VISIT_CALENDAR_PLACE = "Your home";

export const HOME_VISIT_VENUE = "your home";

export function reminderTypeLabel(label: string, visit: VisitKind): string {
  return visit === "home" ? "home customisation" : label;
}

export function isHomeVisit(privateProps: Record<string, string> | null | undefined): boolean {
  return privateProps?.[HOME_VISIT_PROP] === HOME_VISIT_VALUE;
}

export function visitKindOf(privateProps: Record<string, string> | null | undefined): VisitKind {
  return isHomeVisit(privateProps) ? "home" : "studio";
}

export type SgPostalCode = { postalCode: string; sector: string };

export function isSgPostalSector(sector: string): boolean {
  if (!/^\d{2}$/.test(sector)) return false;
  const n = Number(sector);
  return n >= 1 && n <= 82 && n !== 74;
}

export function parseSgPostalCode(input: string): SgPostalCode | null {
  const postalCode = input.trim();
  if (!/^\d{6}$/.test(postalCode)) return null;
  const sector = postalCode.slice(0, 2);
  return isSgPostalSector(sector) ? { postalCode, sector } : null;
}

export type HomeVisitAreaResult = "ok" | "invalid" | "outside";

export function homeVisitAreaCheck(
  postal: string,
  settings: Pick<AppointmentSettings, "homeVisitExcludedSectors">,
): HomeVisitAreaResult {
  const parsed = parseSgPostalCode(postal);
  if (!parsed) return "invalid";
  return settings.homeVisitExcludedSectors.includes(parsed.sector) ? "outside" : "ok";
}

export function homeVisitSpanMinutes(
  party: number,
  settings: Pick<AppointmentSettings, "homeVisitMinutes" | "homeVisitExtraPersonMinutes">,
): number {
  return settings.homeVisitMinutes + (Math.max(1, party) - 1) * settings.homeVisitExtraPersonMinutes;
}

export type HomeVisitBooking = Pick<
  AppointmentSettings,
  "homeVisitMinutes" | "homeVisitExtraPersonMinutes" | "homeVisitExcludedSectors"
> & { leadDays: number; feeLabel: string | null; feeUnread?: boolean };

export type HomeAddress = {
  postalCode: string;
  street: string;
  unit?: string;
  accessNotes?: string;
};

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export function formatHomeAddress(address: HomeAddress): string {
  return [address.street, address.unit ?? "", `Singapore ${address.postalCode}`].map(oneLine).filter(Boolean).join(", ");
}

export function homeVisitNotes(address: HomeAddress, fee?: number): string[] {
  const lines = [HOME_VISIT_PLACE_LABEL];
  if (address.unit) lines.push(`Unit: ${oneLine(address.unit)}`);
  if (address.accessNotes) lines.push(`Access notes: ${oneLine(address.accessNotes)}`);
  if (fee && fee > 0) {
    lines.push(`Home visit fee: $${Number.isInteger(fee) ? fee : fee.toFixed(2)}, paid in person at the visit`);
  }
  return lines;
}
