import { durationPhrase } from "@/lib/appointments/duration";
import { DEFAULT_APPOINTMENT_SETTINGS } from "@/lib/appointments/settings";
import type { Messages } from "@/lib/i18n/messages/types";
import { copyMoney, mapCopyDeep } from "@/lib/pricing/service-copy";

export const HOME_VISIT_BOOKING_HREF = "/appointments?type=customisation&visit=home";

export type HomeFittingTerms = {
  fee: number | null;
  visitMinutes: number;
  extraPersonMinutes: number;
  leadDays: number;
};

export type HomeFittingPhrases = Messages["slides"]["homeFitting"]["phrases"];

export const DEFAULT_HOME_FITTING_TERMS: HomeFittingTerms = {
  fee: 0,
  visitMinutes: DEFAULT_APPOINTMENT_SETTINGS.homeVisitMinutes,
  extraPersonMinutes: DEFAULT_APPOINTMENT_SETTINGS.homeVisitExtraPersonMinutes,
  leadDays: DEFAULT_APPOINTMENT_SETTINGS.homeVisitLeadDays,
};

export function pickFeeLine(
  fee: number | null,
  lines: { charged: string; none: string; unknown: string },
): string {
  if (fee === null) return lines.unknown;
  return fee > 0 ? lines.charged.replaceAll("{homeVisitFee}", copyMoney(fee)) : lines.none;
}

function leadTimePhrase(leadDays: number, phrases: HomeFittingPhrases): string {
  if (leadDays <= 0) return phrases.leadTimeSameDay;
  if (leadDays === 1) return phrases.leadTimeNextDay;
  return phrases.leadTimeDays.replaceAll("{leadDays}", String(leadDays));
}

export function fillHomeFittingCopy<T>(copy: T, terms: HomeFittingTerms, phrases: HomeFittingPhrases): T {
  const visitLength = terms.extraPersonMinutes > 0 ? phrases.visitLengthPerPerson : phrases.visitLengthAnyParty;
  const visitDuration = durationPhrase(terms.visitMinutes, phrases);
  const values: Record<string, string> = {
    homeVisitFeeLine: pickFeeLine(terms.fee, {
      charged: phrases.feeCharged,
      none: phrases.feeNone,
      unknown: phrases.feeUnknown,
    }),
    homeVisitFee: copyMoney(terms.fee ?? 0),
    leadTime: leadTimePhrase(terms.leadDays, phrases),
    visitLength: visitLength
      .replaceAll("{visitDuration}", visitDuration)
      .replaceAll("{extraPersonDuration}", durationPhrase(terms.extraPersonMinutes, phrases)),
    visitDuration,
  };
  return mapCopyDeep(copy, (text) =>
    text.replace(/\{(\w+)\}/g, (placeholder, key: string) => values[key] ?? placeholder),
  );
}
