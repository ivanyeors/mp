import { z } from "zod";
import { MAX_MILESTONES, formatMilestones, parseMilestones, type PointsMilestone } from "./milestones";

export const POINTS_SETTING_KEYS = {
  enabled: "points_enabled",
  launchAt: "points_launch_at",
  earnPerDollar: "points_earn_per_dollar",
  minRedeem: "points_min_redeem",
  maxShare: "points_max_share",
  claimBonus: "points_claim_bonus",
  claimBonusMonths: "points_claim_bonus_months",
  namePillow: "points_name_pillow",
  careSheets: "points_care_sheets",
  careCase: "points_care_case",
  careWhole: "points_care_whole",
  careMonth: "points_care_month",
  sleepNight: "points_sleep_night",
  visit: "points_visit",
  review: "points_review",
  googleReview: "points_google_review",
  milestones: "points_milestones",
  inPersonNoticeAt: "points_in_person_notice_at",
} as const;

export const IN_PERSON_NOTICE_DAYS = 30;

export interface PointsSettings {
  enabled: boolean;
  launchAt: string | null;
  earnPerDollar: number;
  minRedeem: number;
  maxShare: number;
  claimBonus: number;
  claimBonusMonths: number;
  namePillow: number;
  careSheets: number;
  careCase: number;
  careWhole: number;
  careMonth: number;
  sleepNight: number;
  visit: number;
  review: number;
  googleReview: number;
  milestones: PointsMilestone[];
  inPersonNoticeAt: string | null;
}

export const POINTS_DEFAULTS: PointsSettings = {
  enabled: false,
  launchAt: null,
  earnPerDollar: 1,
  minRedeem: 500,
  maxShare: 0.5,
  claimBonus: 1000,
  claimBonusMonths: 3,
  namePillow: 10,
  careSheets: 1,
  careCase: 2,
  careWhole: 5,
  careMonth: 5,
  sleepNight: 1,
  visit: 50,
  review: 100,
  googleReview: 50,
  milestones: [],
  inPersonNoticeAt: null,
};

const num = (v: string | undefined, ok: (n: number) => boolean, fallback: number) => {
  const n = v == null || v.trim() === "" ? NaN : Number(v);
  return Number.isFinite(n) && ok(n) ? n : fallback;
};

export const ACTIVITY_AMOUNT_FIELDS = [
  "careSheets",
  "careCase",
  "careWhole",
  "careMonth",
  "sleepNight",
  "visit",
  "review",
  "googleReview",
] as const satisfies readonly (keyof PointsSettings)[];
export type ActivityAmountField = (typeof ACTIVITY_AMOUNT_FIELDS)[number];

const wholeAmount = (n: number) => Number.isInteger(n) && n >= 0 && n <= 999_999;

const sixDigits = (v: string | undefined, fallback: number) => {
  const t = v?.trim();
  return t && /^\d{1,6}$/.test(t) ? Number(t) : fallback;
};

export function pointsSettingsFromRows(rows: readonly { key: string; value: string | null }[]): PointsSettings {
  const get = (k: string) => rows.find((r) => r.key === k)?.value ?? undefined;
  const launch = get(POINTS_SETTING_KEYS.launchAt)?.trim();
  const amount = (f: ActivityAmountField) => sixDigits(get(POINTS_SETTING_KEYS[f]), POINTS_DEFAULTS[f]);
  return {
    enabled: get(POINTS_SETTING_KEYS.enabled)?.trim().toLowerCase() === "true",
    launchAt: launch && /^\d{4}-\d{2}-\d{2}/.test(launch) && Number.isFinite(Date.parse(launch)) ? new Date(launch).toISOString() : null,
    earnPerDollar: num(get(POINTS_SETTING_KEYS.earnPerDollar), (n) => n >= 0, POINTS_DEFAULTS.earnPerDollar),
    minRedeem: num(get(POINTS_SETTING_KEYS.minRedeem), (n) => Number.isInteger(n) && n >= 0, POINTS_DEFAULTS.minRedeem),
    maxShare: num(get(POINTS_SETTING_KEYS.maxShare), (n) => n >= 0 && n <= 1, POINTS_DEFAULTS.maxShare),
    claimBonus: num(get(POINTS_SETTING_KEYS.claimBonus), (n) => Number.isInteger(n) && n >= 0, POINTS_DEFAULTS.claimBonus),
    claimBonusMonths: num(get(POINTS_SETTING_KEYS.claimBonusMonths), (n) => Number.isInteger(n) && n >= 0, POINTS_DEFAULTS.claimBonusMonths),
    namePillow: num(get(POINTS_SETTING_KEYS.namePillow), wholeAmount, POINTS_DEFAULTS.namePillow),
    careSheets: amount("careSheets"),
    careCase: amount("careCase"),
    careWhole: amount("careWhole"),
    careMonth: amount("careMonth"),
    sleepNight: amount("sleepNight"),
    visit: amount("visit"),
    review: amount("review"),
    googleReview: amount("googleReview"),
    milestones: parseMilestones(get(POINTS_SETTING_KEYS.milestones)),
    inPersonNoticeAt: dayOrNull(get(POINTS_SETTING_KEYS.inPersonNoticeAt)),
  };
}

export function isCalendarDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function dayOrNull(value: string | undefined): string | null {
  const v = value?.trim();
  return v && isCalendarDay(v) ? v : null;
}

export function inPersonPointsFrom(s: Pick<PointsSettings, "inPersonNoticeAt">): Date | null {
  if (!s.inPersonNoticeAt) return null;
  return new Date(Date.parse(`${s.inPersonNoticeAt}T00:00:00+08:00`) + IN_PERSON_NOTICE_DAYS * 24 * 60 * 60 * 1000);
}

export function inPersonPointsLive(s: Pick<PointsSettings, "enabled" | "launchAt" | "inPersonNoticeAt">, now: Date = new Date()): boolean {
  const from = inPersonPointsFrom(s);
  return pointsLive(s, now) && from !== null && from.getTime() <= now.getTime();
}

export function pointsLive(s: Pick<PointsSettings, "enabled" | "launchAt">, now: Date = new Date()): boolean {
  return s.enabled && s.launchAt !== null && Date.parse(s.launchAt) <= now.getTime();
}

export function profilePointsView(s: Pick<PointsSettings, "enabled" | "launchAt">, now: Date = new Date()): "live" | "soon" | "off" {
  if (pointsLive(s, now)) return "live";
  return s.launchAt === null || Date.parse(s.launchAt) > now.getTime() ? "soon" : "off";
}

const activityAmount = z.number().int("Whole points.").min(0, "At least 0.").max(1000, "At most 1,000 points (S$10).");

export const PointsSettingsSchema = z
  .object({
    enabled: z.boolean(),
    launchAt: z
      .string()
      .trim()
      .nullable()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || (/^\d{4}-\d{2}-\d{2}/.test(v) && Number.isFinite(Date.parse(v))), "Pick a launch date and time."),
    earnPerDollar: z.number().min(0, "At least 0.").max(20, "At most 20 points per S$1."),
    minRedeem: z.number().int().min(100, "At least 100 points (S$1).").max(100000).refine((n) => n % 100 === 0, "Use whole dollars: a multiple of 100."),
    maxShare: z.number().gt(0, "Above 0%.").max(1, "At most 100%."),
    claimBonus: z.number().int().min(0).max(100000).refine((n) => n % 100 === 0, "Use whole dollars: a multiple of 100."),
    claimBonusMonths: z.number().int().min(1, "At least 1 month.").max(24, "At most 24 months."),
    namePillow: activityAmount,
    careSheets: activityAmount,
    careCase: activityAmount,
    careWhole: activityAmount,
    careMonth: activityAmount,
    sleepNight: activityAmount,
    visit: activityAmount,
    review: activityAmount,
    googleReview: activityAmount,
    milestones: z
      .array(
        z.object({
          at: z.number().int().min(100, "A milestone is at least 100 points.").max(1_000_000, "A milestone is at most 1,000,000 points.").refine((n) => n % 100 === 0, "Milestones are multiples of 100 points."),
          bonus: z.number().int().min(100, "A bonus is at least 100 points (S$1).").max(100_000, "A bonus is at most 100,000 points.").refine((n) => n % 100 === 0, "Use whole dollars: a multiple of 100."),
        }),
      )
      .max(MAX_MILESTONES, `At most ${MAX_MILESTONES} milestones.`),
    inPersonNoticeAt: z
      .string()
      .trim()
      .nullable()
      .default(null)
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || isCalendarDay(v), "Pick the day the customers were told."),
  })
  .superRefine((s, ctx) => {
    if (s.enabled && !s.launchAt) ctx.addIssue({ code: "custom", path: ["launchAt"], message: "Set the launch date before turning points on." });
    s.milestones.forEach((m, i) => {
      if (i > 0 && m.at <= s.milestones[i - 1]!.at) {
        ctx.addIssue({ code: "custom", path: ["milestones", i, "at"], message: "Each milestone needs more points than the one before it." });
      }
    });
  });

export function pointsSettingsToRows(s: PointsSettings): { upsert: { key: string; value: string }[]; remove: string[] } {
  const upsert: { key: string; value: string }[] = [
    { key: POINTS_SETTING_KEYS.enabled, value: s.enabled ? "true" : "false" },
    { key: POINTS_SETTING_KEYS.earnPerDollar, value: String(s.earnPerDollar) },
    { key: POINTS_SETTING_KEYS.minRedeem, value: String(s.minRedeem) },
    { key: POINTS_SETTING_KEYS.maxShare, value: String(s.maxShare) },
    { key: POINTS_SETTING_KEYS.claimBonus, value: String(s.claimBonus) },
    { key: POINTS_SETTING_KEYS.claimBonusMonths, value: String(s.claimBonusMonths) },
    { key: POINTS_SETTING_KEYS.namePillow, value: String(s.namePillow) },
    ...ACTIVITY_AMOUNT_FIELDS.map((f) => ({ key: POINTS_SETTING_KEYS[f], value: String(s[f]) })),
    { key: POINTS_SETTING_KEYS.milestones, value: formatMilestones(s.milestones) },
  ];
  const remove: string[] = [];
  if (s.launchAt) upsert.push({ key: POINTS_SETTING_KEYS.launchAt, value: new Date(s.launchAt).toISOString() });
  else remove.push(POINTS_SETTING_KEYS.launchAt);
  if (s.inPersonNoticeAt) upsert.push({ key: POINTS_SETTING_KEYS.inPersonNoticeAt, value: s.inPersonNoticeAt });
  else remove.push(POINTS_SETTING_KEYS.inPersonNoticeAt);
  return { upsert, remove };
}
