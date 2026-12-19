import { z } from "zod";

import { addDays, type SgDay } from "@/lib/care/schedule";

export const SLEEP_FEELS = ["too_low", "just_right", "too_high"] as const;
export type SleepFeel = (typeof SLEEP_FEELS)[number];


export type SleepNight = {
  night: SgDay;
  bedtime: string;
  wokeAt: string;
  feel: SleepFeel | null;
};

export function loggableNights(today: SgDay): [lastNight: SgDay, nightBefore: SgDay] {
  return [addDays(today, -1), addDays(today, -2)];
}

export function isLoggableNight(night: string, today: SgDay): boolean {
  return loggableNights(today).includes(night);
}

export function sleptMinutes(bedtime: string, wokeAt: string): number {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return (minutes(wokeAt) - minutes(bedtime) + 24 * 60) % (24 * 60);
}

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "A time like 23:30.");

export const SleepLogSchema = z.object({
  night: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "A night like 2026-12-17."),
  bedtime: clock,
  wokeAt: clock,
  feel: z.enum(SLEEP_FEELS).nullable(),
});

export type SleepLog = z.infer<typeof SleepLogSchema>;
