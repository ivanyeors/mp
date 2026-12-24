import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, House, MapPin } from "lucide-react";

import { ConfirmingRefresh } from "@/components/slide-in-pages/confirming-refresh";
import { HomeVisitBookedTracker } from "@/components/slide-in-pages/home-visit-booked-tracker";
import { Button } from "@/components/ui/button";
import { loadPaidHomeVisit } from "@/lib/appointments/home-visit-payment";
import { appointmentIcsHref } from "@/lib/appointments/ics";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { withLocale } from "@/lib/i18n/routing";
import { copyMoney } from "@/lib/pricing/service-copy";
import { supabaseAdmin } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Home visit booking", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function HomeVisitConfirmedPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { lang } = await params;
  const { session_id: sessionId } = await searchParams;
  const locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const flow = getMessages(locale).slides.bookAppointment.flow;
  const t = flow.homeVisit;
  const p = t.paid;
  const bookAgainHref = withLocale("/appointments?type=customisation&visit=home", locale);

  const view = await loadPaidHomeVisit(supabaseAdmin(), sessionId).catch((e) => {
    console.error("[home-visit/confirmed]", e instanceof Error ? e.message : e);
    return { kind: "confirming" } as const;
  });

  const day = (iso: string) =>
    new Intl.DateTimeFormat(locale === "zh-CN" ? "zh-CN" : "en-SG", {
      timeZone: "Asia/Singapore",
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(new Date(iso));
  const time = (iso: string) =>
    new Intl.DateTimeFormat(locale === "zh-CN" ? "zh-CN" : "en-SG", {
      timeZone: "Asia/Singapore",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  const people = (n: number) => (n === 1 ? flow.personOne : flow.peopleMany.replace("{n}", String(n)));

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col items-center justify-center gap-3 px-4 py-10 text-center">
      {view.kind === "confirming" ? (
        <>
          <CalendarClock aria-hidden className="size-10 text-muted-foreground" />
          <p className="text-lg font-medium">{p.confirmingTitle}</p>
          <ConfirmingRefresh slowMessage={p.confirmingSlow} />
        </>
      ) : view.kind === "unpaid" ? (
        <>
          <p className="text-lg font-medium">{p.unpaidTitle}</p>
          <p className="text-sm text-muted-foreground">{p.unpaidBody}</p>
          <Button asChild variant="outline">
            <Link href={bookAgainHref}>{p.bookAgain}</Link>
          </Button>
        </>
      ) : view.kind === "contact" ? (
        <>
          <CalendarClock aria-hidden className="size-10 text-muted-foreground" />
          <p className="text-lg font-medium">{p.contactTitle}</p>
          <p className="text-sm text-muted-foreground">{p.contactBody.replace("{order}", view.orderNumber)}</p>
        </>
      ) : view.kind === "not_found" ? (
        <>
          <p className="text-lg font-medium">{p.notFoundTitle}</p>
          <p className="text-sm text-muted-foreground">{p.notFoundBody}</p>
          <Button asChild variant="outline">
            <Link href={bookAgainHref}>{p.bookAgain}</Link>
          </Button>
        </>
      ) : (
        <div role="status" className="flex w-full flex-col items-center gap-3">
          <HomeVisitBookedTracker orderNumber={view.orderNumber} />
          <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <House aria-hidden className="size-6" />
          </div>
          <p className="text-lg font-medium">{t.confirmedTitle}</p>
          <p className="text-sm font-medium">
            {day(view.startsAt)}, {time(view.startsAt)} – {time(view.endsAt)}
          </p>
          {view.address ? (
            <p className="flex items-start justify-center gap-1.5 text-sm text-muted-foreground">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words">{view.address}</span>
            </p>
          ) : null}
          <p className="text-sm font-medium">{people(view.partySize)}</p>
          <p className="text-sm font-medium text-primary">
            {p.feePaid.replace("{fee}", copyMoney(view.fee)).replace("{email}", view.email)}
          </p>
          <div className="mt-2 w-full rounded-md border bg-muted/40 p-4 text-left text-sm">
            <p className="font-medium">{t.nextTitle}</p>
            <ol className="mt-2 flex list-decimal flex-col gap-2 pl-5 text-muted-foreground">
              <li>{t.nextInvite}</li>
              <li>{t.nextReminder}</li>
              <li>{t.nextPrepare}</li>
            </ol>
          </div>
          <Button asChild>
            <a
              href={appointmentIcsHref({
                summary: `Mpillow ${flow.customisation}`,
                startIso: view.startsAt,
                endIso: view.endsAt,
                description: `${flow.customisation} · ${people(view.partySize)}`,
                uid: view.eventId,
                place: { visit: "home" },
              })}
              download="appointment.ics"
            >
              {flow.saveToCalendar}
            </a>
          </Button>
          <Button asChild variant="outline">
            <Link href={withLocale("/account/bookings", locale)}>{t.viewBookings}</Link>
          </Button>
        </div>
      )}
    </main>
  );
}
