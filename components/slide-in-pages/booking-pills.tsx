"use client";

import Link from "next/link";

import { useI18n } from "@/lib/i18n/use-i18n";
import { cn } from "@/lib/utils";
import { localeSegment } from "@/lib/i18n/locales";

const BLUE_GRADIENT =
  "linear-gradient(rgb(0, 23, 54) 0%, rgb(43, 105, 188) 100%), linear-gradient(90deg, rgb(7, 55, 120) 0%, rgb(7, 55, 120) 100%)";

const PILL_BASE =
  "relative z-0 flex min-h-28 flex-1 items-center justify-center rounded-full px-8 py-6 text-center text-2xl font-normal shadow-md transition-all duration-300 ease-out hover:z-10 hover:shadow-xl focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] md:min-h-36 md:text-3xl md:hover:rotate-0 md:hover:scale-105";
const BLUE_PILL = "border-0 text-white";
const NEUTRAL_PILL = "border bg-card text-card-foreground hover:border-foreground/20";
const TILT = ["md:-rotate-6", "md:rotate-[12deg] md:-ml-8"] as const;
const THREE_PILLS = "min-h-24 md:px-5 md:text-2xl";
const THREE_TILT = ["md:-rotate-6", "md:rotate-3 md:-ml-4", "md:rotate-[12deg] md:-ml-4"] as const;

type Props = {
  lang: string;
  homeVisits?: boolean;
  onSelect?: (href: string) => void;
  className?: string;
};

export function BookingPills({ lang, homeVisits = false, onSelect, className }: Props) {
  const { m } = useI18n();
  const t = m.slides.bookAppointment.flow;
  const base = `/${localeSegment(lang)}/appointments`;
  const pills = [
    { label: t.customisation, href: `${base}?type=customisation`, primary: true },
    ...(homeVisits
      ? [{ label: t.homeVisit.pill, href: `${base}?type=customisation&visit=home`, primary: false }]
      : []),
    { label: t.readjustment, href: `${base}?type=readjustment`, primary: false },
  ];

  return (
    <div
      className={cn(
        "flex w-full flex-col items-center gap-4 md:flex-row md:justify-center md:gap-0 md:py-4",
        className,
      )}
    >
      {pills.map(({ label, href, primary }, idx) => {
        const cls = cn(
          PILL_BASE,
          primary ? BLUE_PILL : NEUTRAL_PILL,
          homeVisits ? [THREE_PILLS, THREE_TILT[idx]] : TILT[idx],
        );
        const style = primary ? { backgroundImage: BLUE_GRADIENT } : undefined;
        return onSelect ? (
          <button key={href} type="button" className={cls} style={style} onClick={() => onSelect(href)}>
            {label}
          </button>
        ) : (
          <Link key={href} href={href} className={cls} style={style}>
            {label}
          </Link>
        );
      })}
    </div>
  );
}
