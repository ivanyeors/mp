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

export const HOME_VISIT_PAY_PROP = "mpPay";

export const HOME_VISIT_PAY_BY_PROP = "mpPayBy";

export const HOME_VISIT_ORDER_PROP = "mpOrder";

export type HomeVisitPayState = "none" | "awaiting" | "lapsed" | "paid";

export function homeVisitPayState(
  privateProps: Record<string, string> | null | undefined,
  nowMs: number,
): HomeVisitPayState {
  const pay = privateProps?.[HOME_VISIT_PAY_PROP];
  if (pay === "paid") return "paid";
  if (pay !== "awaiting") return "none";
  const payBy = Date.parse(privateProps?.[HOME_VISIT_PAY_BY_PROP] ?? "");
  return Number.isFinite(payBy) && payBy > nowMs ? "awaiting" : "lapsed";
}

export function isUnpaidHomeVisit(state: HomeVisitPayState): boolean {
  return state === "awaiting" || state === "lapsed";
}

export const HOME_VISIT_AWAITING_PREFIX = "Awaiting payment: ";

export type HomeVisitFeeNote = { fee: number; state: "awaiting" | "paid"; orderNumber: string };

const feeText = (fee: number) => `$${Number.isInteger(fee) ? fee : fee.toFixed(2)}`;

export function homeVisitFeeLine(note: HomeVisitFeeNote): string {
  return note.state === "paid"
    ? `Home visit fee: ${feeText(note.fee)}, paid online. Order #${note.orderNumber}`
    : `Home visit fee: ${feeText(note.fee)}, not paid yet. Order #${note.orderNumber}. This is a hold, not a booking. It clears itself if the fee isn't paid.`;
}

export function homeVisitNotes(address: HomeAddress, fee?: HomeVisitFeeNote): string[] {
  const lines = [HOME_VISIT_PLACE_LABEL];
  if (address.unit) lines.push(`Unit: ${oneLine(address.unit)}`);
  if (address.accessNotes) lines.push(`Access notes: ${oneLine(address.accessNotes)}`);
  if (fee && fee.fee > 0) lines.push(homeVisitFeeLine(fee));
  return lines;
}
