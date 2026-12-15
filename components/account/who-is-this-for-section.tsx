import { ChevronDown } from "lucide-react";
import type { AskedUnit } from "@/lib/sleepers/units";
import { WhoIsThisFor, type WhoIsThisForRemove, type WhoIsThisForSave } from "./who-is-this-for";

export function whoSummary(units: readonly Pick<AskedUnit, "saved" | "pointsPaid">[], earn: number | null): string | null {
  const names = units.flatMap((u) => (u.saved ? [u.saved.sleeperId === null ? "you" : (u.saved.name ?? "someone else")] : []));
  if (names.length === units.length) return `For ${[...new Set(names)].join(", ")}`;
  const unpaid = units.filter((u) => !u.saved && !u.pointsPaid).length;
  return earn && unpaid > 0 ? `Earn ${(earn * unpaid).toLocaleString("en-SG")} points` : null;
}

export function WhoIsThisForSection({
  units,
  people,
  earn,
  save,
  remove,
}: {
  units: readonly AskedUnit[];
  people: readonly { id: string; name: string }[];
  earn: number | null;
  save: WhoIsThisForSave;
  remove: WhoIsThisForRemove;
}) {
  if (units.length === 0) return null;
  const summary = whoSummary(units, earn);
  return (
    <details className="group rounded-md border bg-muted/30" data-section="who-is-this-for">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">Who is this for?</span>
        {summary ? <span className="truncate text-xs font-medium text-primary">{summary}</span> : null}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 px-3 pb-3">
        {units.map((u) => (
          <WhoIsThisFor
            key={u.unit}
            orderItemId={u.orderItemId}
            unit={u.unit}
            of={u.of}
            people={people}
            saved={u.saved}
            suggested={u.suggested}
            save={save}
            remove={remove}
            earn={u.pointsPaid ? null : earn}
          />
        ))}
      </div>
    </details>
  );
}
