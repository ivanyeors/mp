"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { ProspectFlowCard } from "./ProspectFlowCard";

const ProspectJourneyCard = dynamic(
  () => import("./ProspectJourneyCard").then((m) => m.ProspectJourneyCard),
  {
    ssr: false,
    loading: () => <div className="min-h-[360px] w-full animate-pulse rounded-xl bg-muted" />,
  },
);

type JourneyView = "flow" | "map";

const VIEWS: { value: JourneyView; label: string }[] = [
  { value: "flow", label: "Flow" },
  { value: "map", label: "Page map" },
];

export function ProspectJourney({ from, to }: { from: string; to: string }) {
  const [view, setView] = useState<JourneyView>("flow");
  const viewSwitch = (
    <div role="group" aria-label="Journey view" className="inline-flex rounded-md border p-0.5">
      {VIEWS.map((v) => (
        <button
          key={v.value}
          type="button"
          aria-pressed={view === v.value}
          onClick={() => setView(v.value)}
          className={`h-8 cursor-pointer rounded-[5px] px-3 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring ${view === v.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
  return view === "flow" ? (
    <ProspectFlowCard from={from} to={to} viewSwitch={viewSwitch} />
  ) : (
    <ProspectJourneyCard from={from} to={to} headerExtra={viewSwitch} />
  );
}
