"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatMinutes } from "@/lib/appointments/duration";
import { homeVisitSpanMinutes, isSgPostalSector } from "@/lib/appointments/home-visit";
import { HOME_VISIT_BOUNDS, normalizeSectors, type AppointmentSettings } from "@/lib/appointments/settings";
import { homeVisitWithTravel } from "@/lib/appointments/slots";

type NumberField = keyof typeof HOME_VISIT_BOUNDS;

const EXAMPLE_PARTY = 2;

const FIELDS: { field: NumberField; label: string; hint: string }[] = [
  {
    field: "homeVisitMinutes",
    label: "Visit length (minutes)",
    hint: "How long the team is at the customer's home. This is the time the customer books. 180 is 3 hours.",
  },
  {
    field: "homeVisitExtraPersonMinutes",
    label: "Each extra person (minutes)",
    hint: "Added to the visit for every person after the first. With 0, a visit is the same length for one person or a group.",
  },
  {
    field: "homeVisitTravelMinutes",
    label: "Travel time kept free before and after (minutes)",
    hint: "Time for the team to get there and back. Customers don't see it on their invite. Changing it also changes the time kept free around visits that are already booked.",
  },
  {
    field: "homeVisitsPerDay",
    label: "Home visits per day",
    hint: "The most home visits customers can book for one day. Once a day is full, it shows no home visit times. Studio bookings are not counted.",
  },
  {
    field: "homeVisitLeadDays",
    label: "Earliest booking (days ahead)",
    hint: "How much notice you need. With 30, a customer booking on 1 November can pick 1 December or later. 0 allows the same day.",
  },
  {
    field: "homeVisitSeats",
    label: "Team members on a home visit",
    hint: "While they are out, the studio takes this many fewer people in each time slot.",
  },
];

export function cappedHomeVisitSeats(s: Pick<AppointmentSettings, "homeVisitSeats" | "slotCapacity">): number {
  return Math.min(s.homeVisitSeats, s.slotCapacity);
}

function boundsOf(field: NumberField, settings: AppointmentSettings): { min: number; max: number } {
  const { min, max } = HOME_VISIT_BOUNDS[field];
  return field === "homeVisitSeats" ? { min, max: Math.min(max, settings.slotCapacity) } : { min, max };
}

function valueOf(field: NumberField, settings: AppointmentSettings): number {
  return field === "homeVisitSeats" ? cappedHomeVisitSeats(settings) : settings[field];
}

function fieldError(field: NumberField, settings: AppointmentSettings): string | null {
  const { min, max } = boundsOf(field, settings);
  const value = valueOf(field, settings);
  if (Number.isInteger(value) && value >= min && value <= max) return null;
  return min === max ? `This can only be ${min}.` : `Enter a whole number from ${min} to ${max}.`;
}

export function homeVisitSettingsError(settings: AppointmentSettings): string | null {
  for (const { field, label } of FIELDS) {
    const error = fieldError(field, settings);
    if (error) return `${label}: ${error}`;
  }
  return null;
}

function workedExample(settings: AppointmentSettings): string {
  const { startMs, endMs } = homeVisitWithTravel(0, EXAMPLE_PARTY, settings);
  const visit = formatMinutes(homeVisitSpanMinutes(EXAMPLE_PARTY, settings));
  return `${EXAMPLE_PARTY} people: ${visit} visit, ${formatMinutes((endMs - startMs) / 60_000)} kept free on the calendar.`;
}

function ExcludedAreas({
  sectors,
  onChange,
  canEdit,
}: {
  sectors: string[];
  onChange: (next: string[]) => void;
  canEdit: boolean;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    if (!text) return;
    if (!isSgPostalSector(text)) {
      setError(`${text} isn't the start of a Singapore postal code. Use two digits from 01 to 82, except 74.`);
      return;
    }
    onChange(normalizeSectors([...sectors, text]));
    setText("");
    setError(null);
  };

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={canEdit ? "excluded-sector" : undefined}>Areas we don&apos;t visit</Label>
      <p id="excluded-sector-hint" className="text-xs text-muted-foreground">
        The first two digits of a postal code. With 62 here, a customer at 628123 can&apos;t
        book a home visit, only a studio.
      </p>
      {canEdit ? (
        <div className="flex items-start gap-2">
          <Input
            id="excluded-sector"
            inputMode="numeric"
            maxLength={2}
            placeholder="62"
            className="w-24"
            value={text}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "excluded-sector-hint excluded-sector-error" : "excluded-sector-hint"}
            onChange={(e) => {
              setText(e.target.value.replace(/\D/g, "").slice(0, 2));
              setError(null);
            }}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              add();
            }}
          />
          <Button type="button" variant="outline" className="min-h-11 md:min-h-9" onClick={add}>
            <Plus className="size-4" /> Add area
          </Button>
        </div>
      ) : null}
      {error ? (
        <p id="excluded-sector-error" role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {sectors.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Areas we don't visit">
          {sectors.map((sector) => (
            <li
              key={sector}
              className="inline-flex min-h-8 items-center rounded-full border border-border bg-muted/40 px-3 text-sm tabular-nums"
            >
              {sector}
              {canEdit ? (
                <button
                  type="button"
                  aria-label={`Remove area ${sector}`}
                  className="-mr-2 ml-1 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground active:bg-press md:size-7"
                  onClick={() => onChange(sectors.filter((s) => s !== sector))}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">None. The team visits anywhere in Singapore.</p>
      )}
    </div>
  );
}

export function HomeVisitSettings({
  draft,
  onPatch,
  canEdit,
  fee,
  feesHref,
}: {
  draft: AppointmentSettings;
  onPatch: (patch: Partial<AppointmentSettings>) => void;
  canEdit: boolean;
  fee: number | null;
  feesHref: string;
}) {
  const invalid = homeVisitSettingsError(draft) !== null;

  return (
    <>
      <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
        <div className="space-y-1">
          <Label htmlFor="home-visits-enabled">Offer home visits</Label>
          <p id="home-visits-enabled-hint" className="text-sm text-muted-foreground">
            Turning this on adds the home fitting section to the home page, opens its own page at
            /home-fitting and gives customers an At your home choice when they book, all together.
            Turning it off hides all three and only stops new home visit bookings. Visits already
            booked stay on the calendar and can still be moved.
          </p>
        </div>
        <Switch
          id="home-visits-enabled"
          checked={draft.homeVisitsEnabled}
          onCheckedChange={(homeVisitsEnabled) => onPatch({ homeVisitsEnabled })}
          aria-describedby="home-visits-enabled-hint"
        />
      </div>

      {FIELDS.map(({ field, label, hint }) => {
        const { min, max } = boundsOf(field, draft);
        const value = valueOf(field, draft);
        const error = fieldError(field, draft);
        const id = `home-visit-${field}`;
        return (
          <div key={field} className="grid gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            <Input
              id={id}
              type="number"
              min={min}
              max={max}
              value={Number.isNaN(value) ? "" : value}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
              onChange={(e) => onPatch({ [field]: e.target.value === "" ? NaN : Number(e.target.value) })}
            />
            {error ? (
              <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
            <p id={`${id}-hint`} className="text-xs text-muted-foreground">
              {hint}
              {field === "homeVisitSeats"
                ? ` It can't be more than People per time slot on the Availability tab, now ${draft.slotCapacity}. Set to ${draft.slotCapacity}, the studio takes no bookings during a home visit.`
                : null}
            </p>
          </div>
        );
      })}

      <p className="rounded-md border bg-muted/40 p-3 text-sm tabular-nums" aria-live="polite">
        {invalid ? "Correct the numbers above to see an example." : workedExample(draft)}
      </p>

      <ExcludedAreas
        sectors={draft.homeVisitExcludedSectors}
        onChange={(homeVisitExcludedSectors) => onPatch({ homeVisitExcludedSectors })}
        canEdit={canEdit}
      />

      <div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
        <p>
          Home visit fee{" "}
          <span className="font-medium text-foreground tabular-nums">
            {fee === null ? "not loaded" : fee > 0 ? `$${fee.toFixed(2)}` : "None"}
          </span>
          . A fee is paid online when the customer books, and shows on the Orders page.{" "}
          <Link href={feesHref} className="underline underline-offset-4">
            Edit in Costings → Service fees
          </Link>
        </p>
      </div>
    </>
  );
}
