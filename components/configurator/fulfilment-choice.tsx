"use client";

import { MapPin, Truck } from "lucide-react";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Fulfilment, Studio } from "@/lib/configurator/counter-pay";
import { cn } from "@/lib/utils";

const CHOICES: { value: Fulfilment; label: string; hint: string; Icon: typeof MapPin }[] = [
  { value: "self_collect", label: "Self-collect", hint: "Taken at the counter. No shipping.", Icon: MapPin },
  { value: "ship", label: "Ship to an address", hint: "Address and shipping option below.", Icon: Truck },
];

export function FulfilmentChoice({
  value,
  onChange,
  studios,
  studioId,
  onStudioChange,
}: {
  value: Fulfilment;
  onChange: (next: Fulfilment) => void;
  studios: Studio[];
  studioId: string | null;
  onStudioChange: (id: string) => void;
}) {
  const studio = studios.find((s) => s.id === studioId) ?? null;
  return (
    <div className="space-y-3">
      <Label id="fulfilment-label" className="text-base font-semibold">
        How the customer gets it
      </Label>
      <div role="radiogroup" aria-labelledby="fulfilment-label" className="grid gap-2 sm:grid-cols-2">
        {CHOICES.map(({ value: choice, label, hint, Icon }) => {
          const selected = value === choice;
          return (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={selected}
              data-fulfilment={choice}
              onClick={() => onChange(choice)}
              className={cn(
                "flex min-h-11 items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected ? "border-primary bg-primary/5" : "hover:border-foreground/30",
              )}
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block font-medium">{label}</span>
                <span className="block text-muted-foreground">{hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      {value === "self_collect" ? (
        studios.length === 0 ? (
          <p className="text-sm text-destructive">
            No studio has an address yet, so Self-collect cannot be used. Add one under Locations, or ship it.
          </p>
        ) : studios.length === 1 ? (
          <p className="text-sm text-muted-foreground">
            Collected at {studios[0].name}, {studios[0].address}.
          </p>
        ) : (
          <div className="space-y-1">
            <Label htmlFor="fulfilment-studio">Collected at</Label>
            <Select value={studioId ?? undefined} onValueChange={onStudioChange}>
              <SelectTrigger id="fulfilment-studio" className="min-h-11 w-full">
                <SelectValue placeholder="Choose a studio" />
              </SelectTrigger>
              <SelectContent sheetTitle="Collected at">
                {studios.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {studio ? <p className="text-xs text-muted-foreground">{studio.address}</p> : null}
          </div>
        )
      ) : null}
    </div>
  );
}
