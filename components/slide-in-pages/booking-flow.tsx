"use client";

import * as React from "react";
import { Check, MapPin } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";

import { useI18n } from "@/lib/i18n/use-i18n";
import { monthKey, useOpenBookingDays } from "@/hooks/use-open-booking-days";
import { type ApptType } from "@/lib/appointments/appt-type";
import { durationPhrase } from "@/lib/appointments/duration";
import {
  HOME_VISIT_PLACE_LABEL,
  formatHomeAddress,
  homeVisitSpanMinutes,
  type HomeVisitBooking,
  type VisitKind,
} from "@/lib/appointments/home-visit";
import { appointmentIcsHref } from "@/lib/appointments/ics";
import { leaveForPayment } from "@/lib/appointments/leave-for-payment";
import { stripeJs } from "@/lib/stripe/browser";
import { MAX_PARTY_SIZE, addSgtDays } from "@/lib/appointments/slots";
import { SUPPORT_WHATSAPP_URL } from "@/lib/contact";
import { LANGUAGE_PREFERENCES, type LanguagePreference } from "@/lib/appointments/language";
import { isFreeVisit } from "@/lib/readjustment/eligibility";
import { formatSgd } from "@/lib/readjustment/format";
import {
  ReadjustmentPurchasePicker,
  UNLISTED,
  type PurchaseSelection,
  type ReadjustmentPurchaseOption,
  type UnlistedWhere,
} from "@/components/slide-in-pages/readjustment-purchase-picker";
import {
  EMPTY_HOME_ADDRESS,
  HomeAddressFields,
  HomeVisitConfirmed,
  HomeVisitSummary,
  VisitChoice,
  homeAddressBody,
  homeAddressReady,
} from "@/components/slide-in-pages/home-visit-fields";
import { cn } from "@/lib/utils";
import { trackGaEvent } from "@/lib/analytics/ga-events";

const HomeVisitPayStep = dynamic(() => import("@/components/slide-in-pages/home-visit-pay-step"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-lg bg-muted" aria-busy="true" />,
});

type PayStep = { clientSecret: string; orderId: string; deadlineMs: number; feeLabel: string };

export type BookingLocation = { id: string; name: string; type: string; address: string };
type Location = BookingLocation;
type Slot = { id: string; startIso: string; endIso: string };
type DaySuggestion = { date: string; count: number };
type ConfirmedPlace = { visit: "studio"; location: Location } | { visit: "home"; address: string };

function sgtToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function sgtDayFromToday(days: number): string {
  const [y, m, d] = sgtToday().split("-").map(Number);
  const day = addSgtDays(y, m, d, days);
  return [String(day.y), String(day.m).padStart(2, "0"), String(day.d).padStart(2, "0")].join("-");
}

function parseYmdLocal(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function dateLabel(ymd: string): string {
  return new Intl.DateTimeFormat("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parseYmdLocal(ymd));
}

function slotLabel(startIso: string): string {
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(startIso));
}

function slotRangeLabel(slot: Slot): string {
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatRange(new Date(slot.startIso), new Date(slot.endIso));
}

const PARTY_SIZES = Array.from({ length: MAX_PARTY_SIZE }, (_, i) => i + 1);

function icsHref(
  place: ConfirmedPlace,
  slot: Slot,
  summary: string,
  description: string,
  eventId: string | null,
): string {
  return appointmentIcsHref({
    summary: `Mpillow ${summary}`,
    startIso: slot.startIso,
    endIso: slot.endIso,
    description,
    uid: eventId ?? `${slot.id}@mpillow`,
    place:
      place.visit === "home"
        ? { visit: "home" }
        : { visit: "studio", location: [place.location.name, place.location.address].filter(Boolean).join(", ") },
  });
}

export type ReadjustmentBooking = {
  purchases: ReadjustmentPurchaseOption[];
  fee: number;
  preselect: string | null;
  prefill: { name: string; phone: string; email: string };
};

export function BookingFlow({
  type,
  readjustment,
  locations,
  slotCapacity = 2,
  slotMinutes = 60,
  studioNote = null,
  homeNote = null,
  homeVisits = null,
  initialVisit = "studio",
  bookingsHref = null,
}: {
  type: ApptType;
  readjustment?: ReadjustmentBooking;
  locations: Location[];
  slotCapacity?: number;
  slotMinutes?: number;
  studioNote?: string | null;
  homeNote?: string | null;
  homeVisits?: HomeVisitBooking | null;
  initialVisit?: VisitKind;
  bookingsHref?: string | null;
}) {
  const { m, locale } = useI18n();
  const router = useRouter();
  const t = m.slides.bookAppointment.flow;
  const rt = m.slides.bookAppointment.readjust;
  const typeLabel = type === "customisation" ? t.customisation : t.readjustment;
  const peopleLabel = (n: number) => (n === 1 ? t.personOne : t.peopleMany.replace("{n}", String(n)));
  const spanLabel = (minutes: number) => durationPhrase(minutes, t);
  const languageLabel: Record<LanguagePreference, string> = {
    english: t.languageEnglish,
    mandarin: t.languageMandarin,
    none: t.languageNone,
  };

  const [selection, setSelection] = React.useState<PurchaseSelection>(() => {
    if (!readjustment) return null;
    const pre = readjustment.purchases.find((p) => p.orderItemId === readjustment.preselect);
    if (pre) return pre.orderItemId;
    return readjustment.purchases.length === 1 ? readjustment.purchases[0].orderItemId : null;
  });
  const [unlistedWhere, setUnlistedWhere] = React.useState<UnlistedWhere | "">("");
  const [unlistedReference, setUnlistedReference] = React.useState("");
  const selectedPurchase =
    readjustment && selection && selection !== UNLISTED
      ? (readjustment.purchases.find((p) => p.orderItemId === selection) ?? null)
      : null;
  const quote = readjustment
    ? selection === UNLISTED
      ? ({ complimentary: false, fee: readjustment.fee } as const)
      : selectedPurchase?.quote ?? null
    : null;
  const purchaseReady = !readjustment || (selection === UNLISTED ? unlistedWhere !== "" : !!selectedPurchase);

  const homeOffer = type === "customisation" ? homeVisits : null;
  const [visitChoice, setVisitChoice] = React.useState<VisitKind>(initialVisit);
  const home = visitChoice === "home" ? homeOffer : null;
  const visit: VisitKind = home ? "home" : "studio";
  const [address, setAddress] = React.useState(EMPTY_HOME_ADDRESS);
  const firstDay = sgtDayFromToday(home?.leadDays ?? 0);

  const [party, setParty] = React.useState(1);
  const slotsNeeded = Math.ceil(party / Math.max(1, slotCapacity));
  const [locationId, setLocationId] = React.useState<string>("");
  const [date, setDate] = React.useState<string>("");
  const [dateOpen, setDateOpen] = React.useState(false);
  const [shownMonth, setShownMonth] = React.useState(() => parseYmdLocal(firstDay));
  const openDays = useOpenBookingDays(party, visit);
  const [slots, setSlots] = React.useState<Slot[]>([]);
  const [suggestions, setSuggestions] = React.useState<DaySuggestion[]>([]);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [slotsLoading, setSlotsLoading] = React.useState(false);
  const [slot, setSlot] = React.useState<Slot | null>(null);
  const [name, setName] = React.useState(readjustment?.prefill.name ?? "");
  const [phone, setPhone] = React.useState(readjustment?.prefill.phone ?? "");
  const [email, setEmail] = React.useState(readjustment?.prefill.email ?? "");
  const [language, setLanguage] = React.useState<LanguagePreference>("none");
  const [marketingEmail, setMarketingEmail] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [payStep, setPayStep] = React.useState<PayStep | null>(null);
  const [payOnStripe, setPayOnStripe] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState<ConfirmedPlace | null>(null);
  const [confirmedFee, setConfirmedFee] = React.useState(0);
  const [confirmedEventId, setConfirmedEventId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!date) return;
    let alive = true;
    setSlotsLoading(true);
    fetch(`/api/appointments/slots?date=${date}&party=${party}${visit === "home" ? "&visit=home" : ""}`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        const next: Slot[] = d?.ok ? d.slots : [];
        setSlots(next);
        setSuggestions(d?.ok ? (d.suggestions ?? []) : []);
        setSlot((picked) => (picked ? (next.find((s) => s.startIso === picked.startIso) ?? null) : null));
      })
      .catch(() => {
        if (alive) {
          setSlots([]);
          setSuggestions([]);
          setSlot(null);
        }
      })
      .finally(() => {
        if (alive) setSlotsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [date, refreshKey, party, visit]);

  const location = locations.find((l) => l.id === locationId) ?? null;
  const emailValid = /^\S+@\S+\.\S+$/.test(email.trim());
  const canSubmit =
    (home ? homeAddressReady(address, home) : !!locationId) &&
    !!slot &&
    !slotsLoading &&
    name.trim().length > 0 &&
    phone.trim().length > 0 &&
    emailValid &&
    purchaseReady &&
    !submitting;

  function chooseVisit(next: VisitKind) {
    const nextFirstDay = sgtDayFromToday(next === "home" ? (homeOffer?.leadDays ?? 0) : 0);
    const nextFirst = parseYmdLocal(nextFirstDay);
    const nextMonth = monthKey(shownMonth) < monthKey(nextFirst) ? nextFirst : shownMonth;
    setVisitChoice(next);
    setSlot(null);
    setError(null);
    setShownMonth(nextMonth);
    if (date && date < nextFirstDay) setDate("");
    void openDays.load(nextMonth, party, next);
  }

  async function openDatePicker(open: boolean) {
    setDateOpen(open);
    if (!open) return;
    const shown = date ? parseYmdLocal(date) : shownMonth;
    setShownMonth(shown);
    const days = await openDays.load(shown);
    const first = parseYmdLocal(firstDay);
    if (date || days?.size !== 0 || monthKey(shown) !== monthKey(first)) return;
    // ponytail: skips ahead one month at most; loop up to the booking limit if whole months fill up.
    const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
    setShownMonth((current) => (monthKey(current) === monthKey(shown) ? next : current));
    void openDays.load(next);
  }

  async function submitReadjustment() {
    if (!readjustment || !slot || !location || !quote) return;
    const purchase =
      selection === UNLISTED
        ? { unlisted: { where: unlistedWhere, reference: unlistedReference.trim() || undefined } }
        : { order_item_id: selection };
    const res = await fetch("/api/readjustments/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...purchase,
        location_id: locationId,
        start_iso: slot.startIso,
        end_iso: slot.endIso,
        guest_name: name.trim(),
        phone: phone.trim(),
        language_preference: language,
        marketing_email: marketingEmail,
      }),
    });
    const body = await res.json().catch(() => null);
    if (res.ok) {
      setConfirmedEventId(body?.eventId ?? null);
      setConfirmedFee(typeof body?.feeAmount === "number" ? body.feeAmount : 0);
      setConfirmed({ visit: "studio", location });
      trackGaEvent({
        name: "book_appointment",
        params: { location_id: String(locationId), location_name: location.name, appointment_type: type },
      });
      router.refresh();
      return;
    }
    if (res.status === 409 && body?.code === "free_visit_taken") {
      setError(rt.errorRequote);
      router.refresh();
      return;
    }
    if (res.status === 409) {
      setError(t.errorSlotTaken);
      setSlot(null);
      setRefreshKey((k) => k + 1);
      openDays.forget();
      return;
    }
    setError(body?.error ?? t.errorGeneric);
  }

  function slotGone(status: number, body: { code?: string } | null): boolean {
    return (status === 409 && !body?.code) || body?.code === "slot_unavailable";
  }

  function refusal(status: number, body: { code?: string; error?: string } | null): string {
    if (slotGone(status, body)) return t.errorSlotTaken;
    switch (body?.code) {
      case "home_visits_disabled":
        return t.homeVisit.errorDisabled;
      case "postal_invalid":
        return t.homeVisit.postalInvalid;
      case "postal_outside":
        return t.homeVisit.postalOutside;
      case "fee_unread":
        return t.homeVisit.errorFeeUnread;
      case "location_closed":
        return t.errorLocationClosed;
      default:
        return body?.error ?? t.errorGeneric;
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const place: ConfirmedPlace | null = home
      ? { visit: "home", address: formatHomeAddress(homeAddressBody(address)) }
      : location
        ? { visit: "studio", location }
        : null;
    if (!canSubmit || !slot || !place) return;
    setSubmitting(true);
    setError(null);
    if (readjustment) {
      try {
        await submitReadjustment();
      } catch {
        setError(t.errorGeneric);
      } finally {
        setSubmitting(false);
      }
      return;
    }
    let leavingToPay = false;
    try {
      const onPage = home?.feeLabel && !payOnStripe ? Boolean(await stripeJs()) : false;
      const res = await fetch("/api/appointments/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(home ? { visit: "home", home_address: homeAddressBody(address) } : { location_id: locationId }),
          start_iso: slot.startIso,
          party_size: party,
          guest_name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          appointment_type: type,
          language_preference: language,
          marketing_email: marketingEmail,
          locale,
          ...(home?.feeLabel ? { payment_ui: onPage ? "elements" : "hosted" } : {}),
        }),
      });
      if (res.ok) {
        const body = await res.json().catch(() => null);
        if (home?.feeLabel && typeof body?.pay?.clientSecret === "string" && typeof body.pay.orderId === "string") {
          setPayStep({
            clientSecret: body.pay.clientSecret,
            orderId: body.pay.orderId,
            deadlineMs: Date.now() + Math.max(0, Number(body.pay.paySeconds) || 0) * 1000,
            feeLabel: home.feeLabel,
          });
          return;
        }
        if (typeof body?.checkoutUrl === "string") {
          leavingToPay = true;
          leaveForPayment(body.checkoutUrl);
          return;
        }
        setConfirmedEventId(body?.eventId ?? null);
        setConfirmed(place);
        trackGaEvent({
          name: "book_appointment",
          params: {
            ...(place.visit === "home"
              ? { location_id: "home", location_name: HOME_VISIT_PLACE_LABEL }
              : { location_id: String(place.location.id), location_name: place.location.name }),
            appointment_type: type,
          },
        });
        return;
      }
      const body = await res.json().catch(() => null);
      setError(refusal(res.status, body));
      if (slotGone(res.status, body)) {
        setSlot(null);
        setRefreshKey((k) => k + 1);
        openDays.forget();
      }
    } catch {
      setError(t.errorGeneric);
    } finally {
      if (!leavingToPay) setSubmitting(false);
    }
  }

  function leavePayStep(why: "back" | "expired" | "failed") {
    setPayStep(null);
    if (why === "failed") setPayOnStripe(true);
    if (why !== "expired") return;
    setError(t.homeVisit.pay.released);
    setSlot(null);
    setRefreshKey((k) => k + 1);
    openDays.forget();
  }

  function bookAnother() {
    setConfirmed(null);
    setConfirmedEventId(null);
    setSlot(null);
    setSlots([]);
    setSuggestions([]);
    setDate("");
    setParty(1);
    openDays.forget();
    setName(readjustment?.prefill.name ?? "");
    setPhone(readjustment?.prefill.phone ?? "");
    setEmail(readjustment?.prefill.email ?? "");
    setLanguage("none");
    setError(null);
    setAddress(EMPTY_HOME_ADDRESS);
  }

  const peopleNote = type === "customisation" ? `${typeLabel} · ${peopleLabel(party)}` : typeLabel;
  const visitWhen = slot && date ? `${dateLabel(date)}, ${slotRangeLabel(slot)}` : null;
  const withStudioNote = (body: React.ReactElement) => (
    <>
      {studioNote && !home ? (
        <p className="mb-5 rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">{studioNote}</p>
      ) : null}
      {body}
    </>
  );

  if (payStep && slot && visitWhen) {
    return (
      <HomeVisitPayStep
        clientSecret={payStep.clientSecret}
        orderId={payStep.orderId}
        deadlineMs={payStep.deadlineMs}
        when={visitWhen}
        address={formatHomeAddress(homeAddressBody(address))}
        people={peopleLabel(party)}
        feeLabel={payStep.feeLabel}
        copy={t.homeVisit}
        onExit={leavePayStep}
      />
    );
  }

  if (confirmed?.visit === "home" && slot && visitWhen) {
    return (
      <HomeVisitConfirmed
        when={visitWhen}
        address={confirmed.address}
        people={peopleLabel(party)}
        calendarHref={icsHref(confirmed, slot, typeLabel, peopleNote, confirmedEventId)}
        bookingsHref={bookingsHref}
        onAgain={bookAnother}
      />
    );
  }

  if (confirmed?.visit === "studio") {
    return withStudioNote(
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Check className="size-6" />
        </div>
        <p className="text-lg font-medium">{t.confirmedTitle}</p>
        <p className="text-sm text-muted-foreground">
          {slot ? (type === "customisation" ? slotRangeLabel(slot) : slotLabel(slot.startIso)) : ""} {t.confirmedAt}{" "}
          {confirmed.location.name}
        </p>
        {type === "customisation" ? <p className="text-sm font-medium">{peopleLabel(party)}</p> : null}
        {readjustment ? (
          <p className="text-sm font-medium text-primary">
            {confirmedFee > 0 ? rt.confirmedFeeDue.replace("{fee}", formatSgd(confirmedFee)) : rt.confirmedFree}
          </p>
        ) : null}
        {confirmed.location.address ? (
          <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
            <MapPin className="size-4 shrink-0" />
            {confirmed.location.address}
          </p>
        ) : null}
        {slot ? (
          <a
            href={icsHref(confirmed, slot, typeLabel, peopleNote, confirmedEventId)}
            download="appointment.ics"
            className={cn(buttonVariants({ variant: "default" }), "mt-2")}
          >
            {t.saveToCalendar}
          </a>
        ) : null}
        <Button variant="outline" onClick={bookAnother}>
          {t.bookAnother}
        </Button>
      </div>,
    );
  }

  const homeSpan = home ? spanLabel(homeVisitSpanMinutes(party, home)) : "";
  const showRange = !!home || slotsNeeded > 1;

  const locationField = (
    <div className="flex flex-col gap-2">
      <Label htmlFor="booking-location">{t.locationLabel}</Label>
      <Select
        value={locationId}
        onValueChange={(id) => {
          setLocationId(id);
          void openDays.load(shownMonth);
        }}
      >
        <SelectTrigger id="booking-location" className="w-full">
          <SelectValue placeholder={t.locationPlaceholder} />
        </SelectTrigger>
        <SelectContent>
          {locations.map((l) => (
            <SelectItem key={l.id} value={l.id}>
              <span className="flex flex-col">
                <span>{l.name}</span>
                {l.address ? (
                  <span className="text-xs text-muted-foreground">{l.address}</span>
                ) : null}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return withStudioNote(
    <form onSubmit={submit} className="flex flex-1 flex-col gap-5">
      {readjustment ? (
        <ReadjustmentPurchasePicker
          purchases={readjustment.purchases}
          fee={readjustment.fee}
          selection={selection}
          onSelect={setSelection}
          where={unlistedWhere}
          onWhere={setUnlistedWhere}
          reference={unlistedReference}
          onReference={setUnlistedReference}
          t={rt}
          locale={locale}
        />
      ) : null}

      {homeOffer ? (
        <VisitChoice visit={visit} visitMinutes={homeOffer.homeVisitMinutes} onChange={chooseVisit} />
      ) : null}
      {home ? (
        <HomeAddressFields
          address={address}
          booking={home}
          onChange={setAddress}
          onStudio={() => chooseVisit("studio")}
        />
      ) : homeOffer ? (
        locationField
      ) : null}

      {type === "customisation" ? (
        <fieldset className="flex flex-col gap-2" aria-describedby="booking-party-hint">
          <legend className="mb-2 text-sm leading-none font-medium">{home ? t.homeVisit.partyLabel : t.partyLabel}</legend>
          <p id="booking-party-hint" className="text-sm text-muted-foreground">
            {home ? t.homeVisit.partyHint : t.partyHint}
          </p>
          <div className="grid grid-cols-4 gap-2">
            {PARTY_SIZES.map((n) => (
              <label key={n} className="relative">
                <input
                  type="radio"
                  name="booking-party"
                  value={n}
                  checked={party === n}
                  onChange={() => {
                    setParty(n);
                    if (home) setSlot(null);
                    void openDays.load(shownMonth, n);
                  }}
                  aria-label={peopleLabel(n)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    buttonVariants({ variant: party === n ? "default" : "outline" }),
                    "w-full cursor-pointer tabular-nums max-md:min-h-11",
                    "peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
                    party === n && "ring-2 ring-ring",
                  )}
                >
                  {n}
                </span>
              </label>
            ))}
          </div>
          {home ? (
            <p className="text-sm text-muted-foreground">
              {t.homeVisit.partySpan.replace("{party}", peopleLabel(party)).replace("{span}", homeSpan)}
            </p>
          ) : slotsNeeded > 1 ? (
            <p className="text-sm text-muted-foreground">
              {t.partySpanNote
                .replace("{capacity}", peopleLabel(slotCapacity))
                .replace("{party}", peopleLabel(party))
                .replace("{span}", spanLabel(slotsNeeded * slotMinutes))}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {t.partyMore}{" "}
            <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              {t.partyMoreLink}
            </a>
          </p>
        </fieldset>
      ) : null}

      {homeOffer ? null : locationField}

      <div className="flex flex-col gap-2">
        <Label htmlFor="booking-date">{t.dateLabel}</Label>
        <DatePicker
          id="booking-date"
          value={date}
          onChange={setDate}
          placeholder={t.datePlaceholder}
          min={firstDay}
          disabledDays={openDays.noOpenTime}
          month={shownMonth}
          onMonthChange={(m) => {
            setShownMonth(m);
            void openDays.load(m);
          }}
          open={dateOpen}
          onOpenChange={(open) => void openDatePicker(open)}
        />
        {home && home.leadDays > 0 ? (
          <p className="text-sm text-muted-foreground">
            {home.leadDays === 1
              ? t.homeVisit.leadNoteOne
              : t.homeVisit.leadNote.replace("{n}", String(home.leadDays))}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2" aria-live="polite">
        <Label>{t.slotLabel}</Label>
        {!date ? (
          <p className="text-sm text-muted-foreground">{t.pickDateFirst}</p>
        ) : slotsLoading ? (
          <p className="text-sm text-muted-foreground">{t.loadingSlots}</p>
        ) : slots.length === 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">{t.noSlots}</p>
            {suggestions.length ? (
              <>
                <p className="text-sm text-muted-foreground">{t.suggestionsIntro}</p>
                <div className="flex flex-col gap-2">
                  {suggestions.map((s) => (
                    <Button
                      key={s.date}
                      type="button"
                      variant="outline"
                      className="h-auto justify-between py-2 max-md:min-h-11"
                      onClick={() => setDate(s.date)}
                    >
                      <span>{dateLabel(s.date)}</span>
                      <span className="text-xs text-muted-foreground">
                        {t.suggestionTimes.replace("{n}", String(s.count))}
                      </span>
                    </Button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : (
          <div className={cn("grid gap-2", showRange ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3 sm:grid-cols-4")}>
            {slots.map((s) => (
              <Button
                key={s.id}
                type="button"
                variant={slot?.id === s.id ? "default" : "outline"}
                className={cn("h-9 max-md:min-h-11", slot?.id === s.id && "ring-2 ring-ring")}
                onClick={() => setSlot(s)}
              >
                {showRange ? slotRangeLabel(s) : slotLabel(s.startIso)}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="booking-name">{t.nameLabel}</Label>
        <Input
          id="booking-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="booking-phone">{t.phoneLabel}</Label>
        <Input
          id="booking-phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoComplete="tel"
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="booking-email">{t.emailLabel}</Label>
        <Input
          id="booking-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
          readOnly={!!readjustment}
          aria-describedby={readjustment ? "booking-email-hint" : undefined}
        />
        {readjustment ? (
          <p id="booking-email-hint" className="text-xs text-muted-foreground">
            {rt.emailLocked}
          </p>
        ) : null}
        <label className="flex items-start gap-2 text-sm text-muted-foreground">
          <Checkbox
            id="booking-marketing-email"
            className="mt-0.5"
            checked={marketingEmail}
            onCheckedChange={(checked) => setMarketingEmail(checked === true)}
          />
          {t.marketingEmail}
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <Label id="booking-language-label">{t.languageLabel}</Label>
        <div
          role="radiogroup"
          aria-labelledby="booking-language-label"
          aria-describedby="booking-language-hint"
          className="grid grid-cols-3 gap-2"
        >
          {LANGUAGE_PREFERENCES.map((pref) => (
            <Button
              key={pref}
              type="button"
              role="radio"
              aria-checked={language === pref}
              variant={language === pref ? "default" : "outline"}
              className={cn("h-auto min-h-9 whitespace-normal px-2 py-2", language === pref && "ring-2 ring-ring")}
              onClick={() => setLanguage(pref)}
            >
              {languageLabel[pref]}
            </Button>
          ))}
        </div>
        <p id="booking-language-hint" className="text-xs text-muted-foreground">
          {t.languageHint}
        </p>
      </div>

      {readjustment ? (
        <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2 text-sm">
          <span className="min-w-0 text-muted-foreground">
            {rt.priceLabel}
            {selectedPurchase ? ` · ${selectedPurchase.label}` : ""}
          </span>
          <span className="shrink-0 whitespace-nowrap font-medium tabular-nums">
            {quote ? (quote.complimentary ? rt.complimentary : formatSgd(quote.fee)) : "—"}
          </span>
        </div>
      ) : null}

      {readjustment && quote && !isFreeVisit(quote) ? (
        <p className="text-xs text-muted-foreground">{rt.feeInPersonNote.replace("{fee}", formatSgd(quote.fee))}</p>
      ) : null}

      {home ? (
        <HomeVisitSummary
          when={visitWhen}
          span={homeSpan}
          address={homeAddressReady(address, home) ? formatHomeAddress(homeAddressBody(address)) : null}
          feeLabel={home.feeLabel}
          feeUnread={home.feeUnread}
          note={homeNote}
        />
      ) : null}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {readjustment && !purchaseReady ? (
        <p className="text-sm text-muted-foreground">{rt.pickFirst}</p>
      ) : null}

      <Button type="submit" disabled={!canSubmit} className="mt-1 h-12 text-base">
        {submitting ? t.submitting : home ? (home.feeLabel ? t.homeVisit.submitPay : t.homeVisit.submit) : t.submit}
      </Button>
    </form>,
  );
}
