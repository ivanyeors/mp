import type { DateRangePreset } from "@/components/ui/date-picker";

const ymdUtc = (year: number, monthIndex: number, day: number) =>
  new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);

export function monthStart(today: string, back = 0): string {
  const [year, month] = today.split("-").map(Number);
  return ymdUtc(year, month - 1 - back, 1);
}

export function rangePresets(today: string): DateRangePreset[] {
  const [year, month, day] = today.split("-").map(Number);
  const until = (label: string, from: string): DateRangePreset => ({ label, range: { from, to: today } });
  return [
    until("Last 7 days", ymdUtc(year, month - 1, day - 6)),
    until("Last 30 days", ymdUtc(year, month - 1, day - 29)),
    until("This month", monthStart(today)),
    { label: "Last month", range: { from: monthStart(today, 1), to: ymdUtc(year, month - 1, 0) } },
    until("Last 3 months", monthStart(today, 2)),
    until("Last 6 months", monthStart(today, 5)),
    until("This year", ymdUtc(year, 0, 1)),
    until("Last 12 months", monthStart(today, 11)),
  ];
}
