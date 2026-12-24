"use client";

import * as React from "react";
import { MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { VisitKind } from "@/lib/appointments/home-visit";
import { cn } from "@/lib/utils";

export type MyBookingView = {
  eventId: string;
  title: string;
  detail: string | null;
  startsAt: string;
  endsAt: string;
  locationId: string | null;
  locationName: string | null;
  visit: VisitKind;
  homeAddress: string | null;
  partySize: number;
  changeable: boolean;
  feeLine: string | null;
};

export type BookingPlace = { id: string; name: string; address: string };

type Slot = { id: string; startIso: string; endIso: string };
type DaySuggestion = { date: string; count: number };

const SGT = "Asia/Singapore";

const whenLabel = (iso: string) =>
  new Intl.DateTimeFormat("en-SG", {
    timeZone: SGT,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

const timeLabel = (iso: string) =>
  new Intl.DateTimeFormat("en-SG", { timeZone: SGT, hour: "numeric", minute: "2-digit" }).format(new Date(iso));

const showsEnd = (b: Pick<MyBookingView, "partySize" | "visit">) => b.partySize > 1 || b.visit === "home";

const slotTimes = (s: Slot, booking: MyBookingView) =>
  showsEnd(booking) ? `${timeLabel(s.startIso)} – ${timeLabel(s.endIso)}` : timeLabel(s.startIso);

const dayLabel = (ymd: string) =>
  new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(
    new Date(`${ymd}T00:00:00Z`),
  );

const sgtToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: SGT, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );

const CURRENT = "current";

export function withCurrentSlot(slots: Slot[], booking: Pick<MyBookingView, "startsAt" | "endsAt">, ymd: string): Slot[] {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: SGT, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(booking.startsAt),
  );
  const start = Date.parse(booking.startsAt);
  if (day !== ymd || slots.some((s) => Date.parse(s.startIso) === start)) return slots;
  return [...slots, { id: CURRENT, startIso: booking.startsAt, endIso: booking.endsAt }].sort(
    (a, b) => Date.parse(a.startIso) - Date.parse(b.startIso),
  );
}

export function MyBookings({
  bookings,
  places,
  closedNote,
}: {
  bookings: MyBookingView[];
  places: BookingPlace[];
  closedNote: string;
}) {
  const [items, setItems] = React.useState(bookings);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [changed, setChanged] = React.useState<string | null>(null);

  return (
    <ul className="space-y-4">
      {items.map((b) => (
        <li key={b.eventId} className="space-y-3 rounded-lg border p-5 sm:p-6">
          <div className="space-y-1">
            <p className="font-medium">{b.title}</p>
            {b.detail ? <p className="text-sm text-muted-foreground">{b.detail}</p> : null}
            <p className="text-sm">
              {whenLabel(b.startsAt)} – {timeLabel(b.endsAt)}
            </p>
            {b.partySize > 1 ? <p className="text-sm text-muted-foreground">{b.partySize} people</p> : null}
            {b.feeLine ? <p className="text-sm font-medium">{b.feeLine}</p> : null}
            {b.locationName ? (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="size-4 shrink-0" />
                {b.locationName}
              </p>
            ) : null}
            {b.visit === "home" && b.homeAddress ? (
              <p className="pl-5.5 text-sm text-muted-foreground">{b.homeAddress}</p>
            ) : null}
          </div>
          {changed === b.eventId ? (
            <p role="status" className="text-sm font-medium text-primary">
              Booking changed. We&apos;ve emailed you an updated calendar invite.
            </p>
          ) : null}
          {editing === b.eventId ? (
            <ChangeBookingForm
              booking={b}
              places={places}
              onCancel={() => setEditing(null)}
              onChanged={(next) => {
                setItems((all) =>
                  all
                    .map((x) => (x.eventId === b.eventId ? { ...x, ...next } : x))
                    .sort((x, y) => Date.parse(x.startsAt) - Date.parse(y.startsAt)),
                );
                setEditing(null);
                setChanged(b.eventId);
              }}
            />
          ) : b.changeable ? (
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => {
                setChanged(null);
                setEditing(b.eventId);
              }}
            >
              {b.visit === "home" ? "Change date or time" : "Change date, time or location"}
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">{closedNote}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

function ChangeBookingForm({
  booking,
  places,
  onCancel,
  onChanged,
}: {
  booking: MyBookingView;
  places: BookingPlace[];
  onCancel: () => void;
  onChanged: (next: Pick<MyBookingView, "startsAt" | "endsAt" | "locationId" | "locationName">) => void;
}) {
  const home = booking.visit === "home";
  const [placeId, setPlaceId] = React.useState(
    places.some((p) => p.id === booking.locationId) ? (booking.locationId as string) : "",
  );
  const [date, setDate] = React.useState("");
  const [slots, setSlots] = React.useState<Slot[]>([]);
  const [suggestions, setSuggestions] = React.useState<DaySuggestion[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [slot, setSlot] = React.useState<Slot | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const asked = React.useRef("");

  async function pickDate(ymd: string) {
    asked.current = ymd;
    setDate(ymd);
    setSlot(null);
    setError(null);
    setLoading(true);
    try {
      const visit = home ? `&visit=home&party=${booking.partySize}` : "";
      const res = await fetch(
        `/api/appointments/slots?date=${ymd}${visit}&exclude=${encodeURIComponent(booking.eventId)}`,
      );
      const body = await res.json().catch(() => null);
      if (asked.current !== ymd) return;
      const free: Slot[] = body?.ok ? body.slots : [];
      setSlots(
        home
          ? free.filter((s) => Date.parse(s.startIso) !== Date.parse(booking.startsAt))
          : body?.ok
            ? withCurrentSlot(free, booking, ymd)
            : [],
      );
      setSuggestions(body?.ok ? (body.suggestions ?? []) : []);
      if (!body?.ok) setError("We couldn't load times for that day. Please try again.");
    } catch {
      if (asked.current === ymd) setError("We couldn't load times for that day. Please try again.");
    } finally {
      if (asked.current === ymd) setLoading(false);
    }
  }

  const canSave = !!slot && (home || !!placeId);

  async function save() {
    if (!canSave || !slot) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/appointments/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: booking.eventId,
          start_iso: slot.startIso,
          end_iso: slot.endIso,
          ...(home ? {} : { location_id: placeId }),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) {
        setError(body?.error ?? "We couldn't change your booking. Please try again.");
        if (body?.code === "taken") setSlot(null);
        return;
      }
      onChanged({
        startsAt: body.starts_at,
        endsAt: body.ends_at,
        locationId: home ? null : placeId,
        locationName: body.location_name,
      });
    } catch {
      setError("We couldn't change your booking. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 border-t pt-4">
      {home ? (
        <div className="space-y-1 text-sm">
          <p className="font-medium">Home visit</p>
          {booking.homeAddress ? <p>{booking.homeAddress}</p> : null}
          <p className="text-muted-foreground">
            To switch to a studio visit, please message us. There are no refunds on a paid home visit fee.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`place-${booking.eventId}`}>Location</Label>
          <Select value={placeId} onValueChange={setPlaceId}>
            <SelectTrigger id={`place-${booking.eventId}`} className="w-full">
              <SelectValue placeholder="Choose a location" />
            </SelectTrigger>
            <SelectContent>
              {places.map((p) => (
                <SelectItem key={p.id} value={p.id} textValue={p.name}>
                  <span className="flex flex-col">
                    <span>{p.name}</span>
                    {p.address ? <span className="text-xs text-muted-foreground">{p.address}</span> : null}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor={`date-${booking.eventId}`}>New date</Label>
        <DatePicker
          id={`date-${booking.eventId}`}
          value={date}
          onChange={(ymd) => void pickDate(ymd)}
          min={sgtToday()}
        />
      </div>

      <div className="flex flex-col gap-2" aria-live="polite">
        <Label>New time</Label>
        {!date ? (
          <p className="text-sm text-muted-foreground">Pick a date to see available times.</p>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">Loading times…</p>
        ) : slots.length === 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">No times left that day.</p>
            {suggestions.length ? (
              <div className="flex flex-col gap-2">
                {suggestions.map((s) => (
                  <Button
                    key={s.date}
                    type="button"
                    variant="outline"
                    className="h-auto justify-between py-2 max-md:min-h-11"
                    onClick={() => void pickDate(s.date)}
                  >
                    <span>{dayLabel(s.date)}</span>
                    <span className="text-xs text-muted-foreground">
                      {s.count} {s.count === 1 ? "time" : "times"}
                    </span>
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className={cn("grid gap-2", showsEnd(booking) ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3 sm:grid-cols-4")}>
            {slots.map((s) => (
              <Button
                key={s.id}
                type="button"
                variant={slot?.id === s.id ? "default" : "outline"}
                className={cn("h-9 max-md:min-h-11", slot?.id === s.id && "ring-2 ring-ring")}
                onClick={() => setSlot(s)}
              >
                {s.id === CURRENT ? `${slotTimes(s, booking)} (now)` : slotTimes(s, booking)}
              </Button>
            ))}
          </div>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" disabled={!canSave || saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save new time"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
          Keep current booking
        </Button>
      </div>
    </div>
  );
}
