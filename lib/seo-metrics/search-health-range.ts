export const SEARCH_HEALTH_RANGES = [
  { value: "28d", label: "28 days", short: "28D", days: 28 },
  { value: "3m", label: "3 months", short: "3M", days: 91 },
  { value: "6m", label: "6 months", short: "6M", days: 182 },
  { value: "12m", label: "12 months", short: "12M", days: 364 },
] as const;

export type SearchHealthRange = (typeof SEARCH_HEALTH_RANGES)[number]["value"];

export const DEFAULT_SEARCH_HEALTH_RANGE: SearchHealthRange = "3m";

export function parseSearchHealthRange(value: unknown): SearchHealthRange {
  return SEARCH_HEALTH_RANGES.find((r) => r.value === value)?.value ?? DEFAULT_SEARCH_HEALTH_RANGE;
}

const DAY_MS = 86_400_000;

export function searchHealthWindow(range: SearchHealthRange, today: string): { from: string; to: string } {
  const days = SEARCH_HEALTH_RANGES.find((r) => r.value === range)!.days;
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * DAY_MS).toISOString().slice(0, 10);
  return { from, to: today };
}
