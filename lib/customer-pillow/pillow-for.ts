export type PillowFor = "self" | "other";

export const PILLOW_FOR_OPTIONS: { value: PillowFor; label: string }[] = [
  { value: "self", label: "For me" },
  { value: "other", label: "For someone else" },
];

export function pillowForOf(data: unknown): PillowFor | null {
  const v = data && typeof data === "object" ? (data as Record<string, unknown>).pillowFor : null;
  return v === "self" || v === "other" ? v : null;
}

export function nameForPillowFor(answer: PillowFor, name: string, ownerName: string): string {
  const typed = name.trim();
  const own = ownerName.trim();
  if (answer === "self") return typed ? name : own;
  return own && typed === own ? "" : name;
}

export function sleeperIdOf(data: unknown): string | null {
  const v = data && typeof data === "object" ? (data as Record<string, unknown>).sleeperId : null;
  return typeof v === "string" && v ? v : null;
}

export const PILLOW_FOR_KEYS = ["pillowFor", "sleeperId", "pillowForBy"] as const;

export function answeredByStaff(data: unknown): boolean {
  return Boolean(data && typeof data === "object" && (data as Record<string, unknown>).pillowForBy === "staff");
}

export function trustsPillowFor(result: { source: string | null; data: unknown }): boolean {
  return result.source !== "staff_assisted" || answeredByStaff(result.data);
}

export function changesPillowFor(stored: Record<string, unknown> | null, sent: Record<string, unknown>): boolean {
  return (["pillowFor", "sleeperId"] as const).some(
    (key) => Object.hasOwn(sent, key) && (sent[key] ?? null) !== (stored?.[key] ?? null),
  );
}
