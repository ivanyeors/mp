import { addDays, type SgDay } from "@/lib/care/schedule";
import { loggableNights, sleptMinutes, type SleepFeel, type SleepNight } from "@/lib/sleep/nights";
import { readjustmentsBooked, type HomePillows, type HomeVisits } from "./tiles";

export const WEEK_NIGHTS = 7;
export const NUDGE_NIGHTS = 3;

export type SleepHome = {
  today: SgDay;
  nights: SleepNight[];
  perNight: number;
  paidNights: SgDay[];
};

export type SleepBar = { night: SgDay; minutes: number | null; feel: SleepFeel | null };

export type NudgeFeel = Exclude<SleepFeel, "just_right">;

export type FirmnessNudge = { feel: NudgeFeel; nights: number }[];

export type SleepChoice = { night: SgDay; saved: SleepNight | null; pays: boolean };

export const FEEL_LABELS: Record<SleepFeel, string> = { too_low: "Too low", just_right: "Just right", too_high: "Too high" };

export const hoursSlept = (minutes: number) => (minutes / 60).toFixed(1);

export function savedLine(points: number): string {
  return points > 0 ? `+${points} ${points === 1 ? "point" : "points"} earned` : "Saved";
}

export function nudgeLine(nudge: FirmnessNudge): string {
  const parts = nudge.map((n) => `${n.feel === "too_high" ? "too high" : "too low"} on ${n.nights} nights`);
  return `Your pillow felt ${parts.join(" and ")} this week.`;
}

export function sleepWeek(nights: readonly SleepNight[], today: SgDay): SleepBar[] {
  const byNight = new Map(nights.map((n) => [n.night, n]));
  return Array.from({ length: WEEK_NIGHTS }, (_, i) => {
    const night = addDays(today, i - WEEK_NIGHTS);
    const logged = byNight.get(night);
    return { night, minutes: logged ? sleptMinutes(logged.bedtime, logged.wokeAt) : null, feel: logged?.feel ?? null };
  });
}

export function firmnessNudge(week: readonly SleepBar[]): FirmnessNudge {
  return (["too_high", "too_low"] as const)
    .map((feel) => ({ feel, nights: week.filter((b) => b.minutes !== null && b.feel === feel).length }))
    .filter((n) => n.nights >= NUDGE_NIGHTS);
}

export function sleepChoices(home: SleepHome): SleepChoice[] {
  return loggableNights(home.today).map((night) => ({
    night,
    saved: home.nights.find((n) => n.night === night) ?? null,
    pays: home.perNight > 0 && !home.paidNights.includes(night),
  }));
}

export function sleepReadjustment(visits: HomeVisits | null, pillows: HomePillows | null): string | null | undefined {
  if (!visits) return undefined;
  const people = pillows?.people ?? [];
  const own = people.find((p) => p.name === null && p.pillow);
  if (own) return readjustmentsBooked(people, pillows?.units ?? [], visits.readjustments)[own.key] ?? null;
  if (people.some((p) => p.name !== null && p.pillow)) return null;
  return [...visits.readjustments].sort((a, b) => a.on.localeCompare(b.on))[0]?.on ?? null;
}
