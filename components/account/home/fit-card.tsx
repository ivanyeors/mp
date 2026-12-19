"use client";

import { useState } from "react";
import Image from "next/image";
import { Ruler } from "lucide-react";
import { dateLabel, dayLabel } from "@/lib/account-home/dates";
import type { HomeFitting } from "@/lib/account-home/tiles";
import { cn } from "@/lib/utils";
import { Tile, TileHeading } from "./tile";

const inches = (n: number | null) => (n === null ? "–" : String(Number(n.toFixed(2))));

export function FitCard({ people }: { people: HomeFitting[] }) {
  const [selected, setSelected] = useState(people[0]?.key ?? "");
  const fitting = people.find((p) => p.key === selected) ?? people[0];
  if (!fitting) return null;
  const weekday = dayLabel(fitting.fittedAt).split(" ")[0];
  return (
    <Tile name="fit" className="flex flex-col gap-4">
      <TileHeading
        icon={Ruler}
        aside={
          fitting.size ? (
            <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-medium text-blue-700 dark:text-blue-300">
              {`Recommended size ${fitting.size}`}
            </span>
          ) : null
        }
      >
        {fitting.name ? `${fitting.name}'s fit card` : "Your fit card"}
      </TileHeading>
      {people.length > 1 ? (
        <div role="group" aria-label="Whose fit card" className="flex flex-wrap gap-1.5">
          {people.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={p.key === fitting.key}
              onClick={() => setSelected(p.key)}
              className={cn(
                "min-h-11 rounded-full border px-3 text-sm md:min-h-8",
                p.key === fitting.key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.name ?? "You"}
            </button>
          ))}
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {[`In-store fitting · ${weekday} ${dateLabel(fitting.fittedAt)}`, fitting.servicedBy ? `fitted by ${fitting.servicedBy}` : null]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {fitting.measurements.map((m) => (
          <li key={m.letter} className="relative rounded-xl border p-3">
            <span className="badge-brand absolute left-2 top-2 flex size-5 items-center justify-center rounded text-[0.65rem] font-semibold">
              {m.letter}
            </span>
            <Image src={m.icon} alt="" width={64} height={64} className="mx-auto h-16 w-auto" unoptimized />
            <p className="mt-2 text-xs text-muted-foreground">{m.label}</p>
            <p className="text-2xl font-semibold tabular-nums">
              {inches(m.inches)}
              {m.inches === null ? null : <span className="ml-1 text-xs font-normal text-muted-foreground">in</span>}
            </p>
          </li>
        ))}
      </ul>
    </Tile>
  );
}
