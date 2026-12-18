import { nameForPillowFor, type PillowFor } from "@/lib/customer-pillow/pillow-for";
import type { Sleeper } from "@/lib/customer-pillow/people";

export type PillowForPick = { pillowFor?: PillowFor; sleeperId?: string | null; name: string };

export const SLEEPER_CHOICE = "sleeper:";

export function pillowForChoices(sleepers: readonly Sleeper[], holder = "me"): { value: string; label: string }[] {
  return [
    { value: "self", label: `For ${holder}` },
    ...sleepers.map((s) => ({ value: `${SLEEPER_CHOICE}${s.id}`, label: `For ${s.name}` })),
    { value: "other", label: "For someone else" },
  ];
}

export function pillowForChoiceOf(pick: PillowForPick, sleepers: readonly Sleeper[]): string {
  if (pick.pillowFor === "self") return "self";
  if (pick.pillowFor !== "other") return "";
  return pick.sleeperId && sleepers.some((s) => s.id === pick.sleeperId) ? `${SLEEPER_CHOICE}${pick.sleeperId}` : "other";
}

export function pickPillowFor(
  choice: string,
  prev: PillowForPick,
  ownerName: string,
  sleepers: readonly Sleeper[],
): PillowForPick {
  const sleeper = choice.startsWith(SLEEPER_CHOICE) ? sleepers.find((s) => `${SLEEPER_CHOICE}${s.id}` === choice) : undefined;
  if (sleeper) return { pillowFor: "other", sleeperId: sleeper.id, name: sleeper.name };
  const answer: PillowFor = choice === "self" ? "self" : "other";
  const typed = prev.sleeperId ? "" : prev.name;
  return { pillowFor: answer, sleeperId: null, name: nameForPillowFor(answer, typed, ownerName) };
}

export function sleeperAfterTyping(name: string, sleeperId: string | null | undefined, sleepers: readonly Sleeper[]): string | null {
  const picked = sleepers.find((s) => s.id === sleeperId);
  return picked && picked.name.trim().toLowerCase() === name.trim().toLowerCase() ? picked.id : null;
}
