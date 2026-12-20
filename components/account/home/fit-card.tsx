"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dateLabel, dayLabel } from "@/lib/account-home/dates";
import type { HomeFitting, HomePerson } from "@/lib/account-home/tiles";
import { cn } from "@/lib/utils";
import { PersonAvatar, toneOf, useShowing } from "./showing";
import { Tile, TileHeading } from "./tile";

const inches = (n: number | null) => (n === null ? "–" : String(Number(n.toFixed(2))));

type FitEntry = { key: string; name: string | null; fitting: HomeFitting | null };

export function fitEntries(fittings: readonly HomeFitting[], everyone: readonly Pick<HomePerson, "key" | "name" | "pillow">[]): FitEntry[] {
  const fitKey = (p: Pick<HomePerson, "key" | "name">) => (p.name === null ? "holder" : p.key);
  const listed = everyone.length > 1 ? everyone.filter((p) => p.pillow) : [];
  return [
    ...listed.map((p) => ({ key: p.key, name: p.name, fitting: fittings.find((f) => f.key === fitKey(p)) ?? null })),
    ...fittings.filter((f) => !listed.some((p) => fitKey(p) === f.key)).map((f) => ({ key: f.key, name: f.name, fitting: f })),
  ];
}

export function FitCard({
  people,
  everyone = [],
  bookFitting = "",
}: {
  people: HomeFitting[];
  everyone?: readonly Pick<HomePerson, "key" | "name" | "pillow">[];
  bookFitting?: string;
}) {
  const entries = fitEntries(people, everyone);
  const [selected, setSelected] = useState(entries.find((e) => e.fitting)?.key ?? entries[0]?.key ?? "");
  const { showing } = useShowing();
  const followed = entries.find((e) => e.key === showing) ?? null;
  const entry = followed ?? entries.find((e) => e.key === selected) ?? entries[0];
  if (!entry) return null;
  const fitting = entry.fitting;
  const label = (e: FitEntry) => e.name ?? "You";
  return (
    <Tile name="fit" data-fit={entry.key} className="flex flex-col gap-4">
      <TileHeading
        icon={Ruler}
        aside={
          fitting?.size ? (
            <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-medium text-blue-700 dark:text-blue-300">
              {`Recommended size ${fitting.size}`}
            </span>
          ) : null
        }
      >
        {entry.name ? `${entry.name}'s fit card` : "Your fit card"}
      </TileHeading>
      {entries.length > 1 && !followed ? (
        <div role="group" aria-label="Whose fit card" className="flex flex-wrap gap-1.5">
          {entries.map((e) => (
            <button
              key={e.key}
              type="button"
              aria-pressed={e.key === entry.key}
              onClick={() => setSelected(e.key)}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pl-1.5 pr-3 text-sm md:min-h-8",
                e.key === entry.key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {everyone.length > 1 ? <PersonAvatar label={label(e)} tone={toneOf(everyone, e.key)} className="size-6 text-[0.6rem]" /> : null}
              {label(e)}
            </button>
          ))}
        </div>
      ) : null}
      {fitting ? <Fitting fitting={fitting} /> : (
        <div data-section="no-fitting" className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{`No in-store fitting on file for ${entry.name ?? "you"} yet.`}</p>
          <Button asChild variant="outline" size="sm">
            <Link href={bookFitting}>Book a fitting</Link>
          </Button>
        </div>
      )}
    </Tile>
  );
}

function Fitting({ fitting }: { fitting: HomeFitting }) {
  const weekday = dayLabel(fitting.fittedAt).split(" ")[0];
  return (
    <>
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
    </>
  );
}
