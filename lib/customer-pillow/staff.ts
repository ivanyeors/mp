import { z } from "zod";

import type { Sleeper } from "./people";
import type { PillowsOnRecord } from "./view";

export const SLEEPER_NAME_MAX = 80;

export const SleeperName = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1, "Type a name or nickname.").max(SLEEPER_NAME_MAX, `Keep the name to ${SLEEPER_NAME_MAX} characters.`));

export const PersonPick = z.union([
  z.object({ sleeperId: z.guid().nullable() }).strict(),
  z.object({ newName: SleeperName }).strict(),
]);
export type PersonPick = z.input<typeof PersonPick>;

export type StaffUnit = {
  orderItemId: string;
  unit: number;
  orderId: string;
  orderNumber: string | null;
  paidAt: string;
  productType: "pillow" | "bolster";
  name: string;
  size: string | null;
  answered: boolean;
  forSomeoneUnnamed: boolean;
  sleeperId: string | null;
  removedByCustomer: boolean;
};

export type StaffPeople = {
  pillows: PillowsOnRecord;
  units: StaffUnit[];
  fittingSleepers: Record<string, string | null>;
};

export type StaffPeopleResult = StaffPeople | null;

export function sleepersOf(people: Pick<StaffPeople, "pillows">): Sleeper[] {
  return people.pillows.flatMap((p) => (p.sleeper ? [p.sleeper] : []));
}

export function readjustDraftKey(customerId: string, sleeperId: string | null): string {
  return sleeperId === null ? `readjust:${customerId}` : `readjust:${customerId}:${sleeperId}`;
}

export function unitsFor(units: readonly StaffUnit[], sleeperId: string | null): StaffUnit[] {
  return units.filter((u) => !u.forSomeoneUnnamed && u.sleeperId === sleeperId);
}

export function unnamedUnits(units: readonly StaffUnit[]): StaffUnit[] {
  return units.filter((u) => u.forSomeoneUnnamed);
}

export function holderName(customer: { first_name: string | null; last_name: string | null; email?: string | null }): string {
  const full = [customer.first_name, customer.last_name].map((s) => s?.trim()).filter(Boolean).join(" ");
  return full || customer.email?.trim() || "Account holder";
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function findSleeperByName(sleepers: readonly Sleeper[], name: string | null): Sleeper | null {
  if (!name?.trim()) return null;
  return sleepers.find((s) => sameName(s.name, name)) ?? null;
}

export type PersonOption = { sleeperId: string | null; name: string };

export function personOptions(holder: string, sleepers: readonly Sleeper[], nameOnForm: string | null = null): PersonOption[] {
  const all: PersonOption[] = [{ sleeperId: null, name: holder }, ...sleepers.map((s) => ({ sleeperId: s.id, name: s.name }))];
  const onForm = findSleeperByName(sleepers, nameOnForm);
  if (!onForm) return all;
  return [...all.filter((o) => o.sleeperId === onForm.id), ...all.filter((o) => o.sleeperId !== onForm.id)];
}

export function personName(holder: string, sleepers: readonly Sleeper[], sleeperId: string | null): string {
  if (sleeperId === null) return holder;
  return sleepers.find((s) => s.id === sleeperId)?.name ?? holder;
}

export function guideFor<F extends { id: string }>(
  sleeper: Sleeper | null,
  customer: { first_name: string | null; last_name: string | null },
  fittings: readonly F[],
  fittingSleepers: Readonly<Record<string, string | null>>,
): { customer: { first_name: string | null; last_name: string | null }; fittings: F[] } {
  const id = sleeper?.id ?? null;
  return {
    customer: sleeper ? { first_name: sleeper.name, last_name: null } : customer,
    fittings: fittings.filter((f) => (fittingSleepers[f.id] ?? null) === id),
  };
}

export type SleeperTies = { units: number; link: boolean; fittings: number };

export function sleeperRemovalRefusal(name: string, ties: SleeperTies): string | null {
  const parts = [
    ties.units > 0 ? `${ties.units} pillow${ties.units === 1 ? "" : "s"} or bolster${ties.units === 1 ? "" : "s"} bought` : null,
    ties.link ? "a linked pillow" : null,
    ties.fittings > 0 ? `${ties.fittings} fitting${ties.fittings === 1 ? "" : "s"}` : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return null;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return `${name} has ${list} on record, so the name cannot be removed. Rename it, or move those to someone else first.`;
}
