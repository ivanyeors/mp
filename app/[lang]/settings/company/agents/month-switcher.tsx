import Link from "next/link";
import { cn } from "@/lib/utils";
import { fmtMonth } from "./format";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function monthsNewestFirst(...lists: readonly (readonly { month: string }[] | null)[]): string[] {
  const all = new Set(lists.flatMap((l) => (l ?? []).map((m) => m.month)));
  return [...all].filter((m) => MONTH.test(m)).sort((a, b) => b.localeCompare(a));
}

export function pickMonth(available: readonly string[], wanted: string | string[] | undefined): string | null {
  const asked = Array.isArray(wanted) ? wanted[0] : wanted;
  return asked && available.includes(asked) ? asked : (available[0] ?? null);
}

export function monthHref(path: string, month: string, anchor: string): string {
  return `${path}?${new URLSearchParams({ month })}#${anchor}`;
}

export function MonthSwitcher({ months, selected, path, anchor }: { months: readonly string[]; selected: string; path: string; anchor: string }) {
  if (months.length < 2) return null;
  return (
    <nav aria-label="Month" className="-mx-1 overflow-x-auto px-1 pb-1">
      <ul className="inline-flex gap-1 rounded-full border bg-muted/40 p-1">
        {months.map((m) => {
          const current = m === selected;
          return (
            <li key={m}>
              <Link
                href={monthHref(path, m, anchor)}
                aria-current={current ? "true" : undefined}
                className={cn(
                  "block whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  current ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {fmtMonth(m)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
