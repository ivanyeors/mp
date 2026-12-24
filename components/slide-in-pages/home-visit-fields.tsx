"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarClock, Check, House, Info, MapPin, Store } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { durationPhrase } from "@/lib/appointments/duration";
import {
  homeVisitAreaCheck,
  type HomeAddress,
  type HomeVisitBooking,
  type VisitKind,
} from "@/lib/appointments/home-visit";
import { SUPPORT_WHATSAPP_URL } from "@/lib/contact";
import { useI18n } from "@/lib/i18n/use-i18n";
import { cn } from "@/lib/utils";

const MIN_STREET_CHARS = 3;

export type HomeAddressDraft = Required<HomeAddress>;

export const EMPTY_HOME_ADDRESS: HomeAddressDraft = { postalCode: "", street: "", unit: "", accessNotes: "" };

export function homeAddressReady(address: HomeAddressDraft, booking: HomeVisitBooking): boolean {
  return homeVisitAreaCheck(address.postalCode, booking) === "ok" && address.street.trim().length >= MIN_STREET_CHARS;
}

export function homeAddressBody(address: HomeAddressDraft): HomeAddress {
  const unit = address.unit.trim();
  const accessNotes = address.accessNotes.trim();
  return {
    postalCode: address.postalCode,
    street: address.street.trim(),
    ...(unit ? { unit } : {}),
    ...(accessNotes ? { accessNotes } : {}),
  };
}

export function VisitChoice({
  visit,
  visitMinutes,
  onChange,
}: {
  visit: VisitKind;
  visitMinutes: number;
  onChange: (visit: VisitKind) => void;
}) {
  const { m } = useI18n();
  const flow = m.slides.bookAppointment.flow;
  const t = flow.homeVisit;
  const options = [
    { value: "studio", label: t.whereStudio, hint: null, Icon: Store },
    {
      value: "home",
      label: t.whereHome,
      hint: t.whereHomeHint.replace("{duration}", durationPhrase(visitMinutes, flow)),
      Icon: House,
    },
  ] as const;

  return (
    <fieldset>
      <legend className="mb-2 text-sm leading-none font-medium">{t.whereLabel}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(({ value, label, hint, Icon }) => (
          <label key={value} className="relative flex cursor-pointer">
            <input
              type="radio"
              name="booking-visit"
              value={value}
              checked={visit === value}
              onChange={() => onChange(value)}
              aria-describedby={hint ? `booking-visit-${value}-hint` : undefined}
              aria-label={label}
              className="peer sr-only"
            />
            <span
              className={cn(
                "flex min-h-11 w-full gap-3 rounded-lg border px-3 py-3 text-sm transition-colors",
                hint ? "items-start" : "items-center",
                "peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
                visit === value ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-accent",
              )}
            >
              <Icon aria-hidden className={cn("size-4 shrink-0", hint && "mt-0.5")} />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">{label}</span>
                {hint ? (
                  <span id={`booking-visit-${value}-hint`} className="text-muted-foreground">
                    {hint}
                  </span>
                ) : null}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function HomeAddressFields({
  address,
  booking,
  onChange,
  onStudio,
}: {
  address: HomeAddressDraft;
  booking: HomeVisitBooking;
  onChange: (address: HomeAddressDraft) => void;
  onStudio: () => void;
}) {
  const { m } = useI18n();
  const t = m.slides.bookAppointment.flow.homeVisit;
  const [postalLeft, setPostalLeft] = React.useState(false);
  const typed = address.postalCode.length;
  const area = typed === 6 || (typed > 0 && postalLeft) ? homeVisitAreaCheck(address.postalCode, booking) : null;
  const refused = area === "invalid" || area === "outside";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="booking-postal">{t.postalLabel}</Label>
        <Input
          id="booking-postal"
          inputMode="numeric"
          autoComplete="postal-code"
          value={address.postalCode}
          onChange={(e) => onChange({ ...address, postalCode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
          onBlur={() => setPostalLeft(true)}
          aria-invalid={refused || undefined}
          aria-describedby="booking-postal-status"
          required
        />
        <div id="booking-postal-status" aria-live="polite" className="text-sm empty:hidden">
          {area === "ok" ? (
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <Check aria-hidden className="size-4 shrink-0 text-primary" />
              {t.postalOk}
            </p>
          ) : null}
          {area === "invalid" ? <p className="text-destructive">{t.postalInvalid}</p> : null}
          {area === "outside" ? <p>{t.postalOutside}</p> : null}
        </div>
        {area === "outside" ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={onStudio}>
              {t.switchToStudio}
            </Button>
            <a
              href={SUPPORT_WHATSAPP_URL}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "outline" })}
            >
              {t.messageUs}
            </a>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="booking-street">{t.streetLabel}</Label>
        <Input
          id="booking-street"
          autoComplete="address-line1"
          value={address.street}
          onChange={(e) => onChange({ ...address, street: e.target.value })}
          minLength={MIN_STREET_CHARS}
          maxLength={200}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="booking-unit">{t.unitLabel}</Label>
        <Input
          id="booking-unit"
          autoComplete="address-line2"
          value={address.unit}
          onChange={(e) => onChange({ ...address, unit: e.target.value })}
          maxLength={20}
          aria-describedby="booking-unit-hint"
        />
        <p id="booking-unit-hint" className="text-xs text-muted-foreground">
          {t.unitHint}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="booking-access">{t.accessLabel}</Label>
        <Textarea
          id="booking-access"
          value={address.accessNotes}
          onChange={(e) => onChange({ ...address, accessNotes: e.target.value })}
          maxLength={300}
          aria-describedby="booking-access-hint"
        />
        <p id="booking-access-hint" className="text-xs text-muted-foreground">
          {t.accessHint}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">{t.addressUse}</p>
    </div>
  );
}

export function HomeVisitSummary({
  when,
  span,
  address,
  feeLabel,
  feeUnread,
  note,
}: {
  when: string | null;
  span: string;
  address: string | null;
  feeLabel: string | null;
  feeUnread?: boolean;
  note: string | null;
}) {
  const { m } = useI18n();
  const t = m.slides.bookAppointment.flow.homeVisit;
  return (
    <section
      aria-labelledby="booking-summary-title"
      className="flex flex-col gap-3 rounded-md border bg-muted/40 p-4 text-sm"
    >
      <p id="booking-summary-title" className="font-medium">
        {t.summaryTitle}
      </p>
      <p className="flex items-start gap-2">
        <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="flex flex-col">
          {when ? <span>{when}</span> : null}
          <span className={cn(when && "text-muted-foreground")}>{t.summarySpan.replace("{span}", span)}</span>
        </span>
      </p>
      {address ? (
        <p className="flex items-start gap-2">
          <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 break-words">{address}</span>
        </p>
      ) : null}
      <div className="flex flex-col gap-2 border-t pt-3">
        {feeUnread ? null : (
          <p className="font-medium">{feeLabel ? t.feeLine.replace("{fee}", feeLabel) : t.feeNone}</p>
        )}
        {feeLabel && !feeUnread ? (
          <p className="text-muted-foreground">
            {t.payNote} {t.noRefund}
          </p>
        ) : null}
        {note ? <p className="text-muted-foreground">{note}</p> : null}
        <p className="flex items-start gap-2 text-muted-foreground">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t.adultNote}
        </p>
      </div>
    </section>
  );
}

export function HomeVisitConfirmed({
  when,
  address,
  people,
  calendarHref,
  bookingsHref,
  onAgain,
}: {
  when: string;
  address: string;
  people: string;
  calendarHref: string;
  bookingsHref: string | null;
  onAgain: () => void;
}) {
  const { m } = useI18n();
  const flow = m.slides.bookAppointment.flow;
  const t = flow.homeVisit;
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <House aria-hidden className="size-6" />
      </div>
      <p className="text-lg font-medium">{t.confirmedTitle}</p>
      <p className="text-sm font-medium">{when}</p>
      <p className="flex items-start justify-center gap-1.5 text-sm text-muted-foreground">
        <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 break-words">{address}</span>
      </p>
      <p className="text-sm font-medium">{people}</p>
      <div className="mt-2 w-full rounded-md border bg-muted/40 p-4 text-left text-sm">
        <p className="font-medium">{t.nextTitle}</p>
        <ol className="mt-2 flex list-decimal flex-col gap-2 pl-5 text-muted-foreground">
          <li>{t.nextInvite}</li>
          <li>{t.nextReminder}</li>
          <li>{t.nextPrepare}</li>
        </ol>
      </div>
      <a href={calendarHref} download="appointment.ics" className={cn(buttonVariants({ variant: "default" }), "mt-2")}>
        {flow.saveToCalendar}
      </a>
      {bookingsHref ? (
        <Link href={bookingsHref} className={buttonVariants({ variant: "outline" })}>
          {t.viewBookings}
        </Link>
      ) : null}
      <Button variant={bookingsHref ? "ghost" : "outline"} onClick={onAgain}>
        {flow.bookAnother}
      </Button>
    </div>
  );
}
