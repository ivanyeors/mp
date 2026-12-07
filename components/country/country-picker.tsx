"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Ripple } from "@/components/ui/shadcn-io/ripple";
import { COUNTRY_COOKIE_NAME, dotPath, flagEmoji, frameFor, marketFor, type RegionGroup } from "@/lib/country/market";
import { COUNTRY_POINT, REGION_DOTS, WORLD_GRID } from "@/lib/geo/world-dots";
import { CURRENCY_CONFIG } from "@/lib/i18n/currencies";
import { LOCALE_COOKIE_NAME, type Locale } from "@/lib/i18n/locales";
import type { Messages } from "@/lib/i18n/messages/types";
import { withLocale } from "@/lib/i18n/routing";
import { useCurrency } from "@/lib/shop/currency-context";
import { cn } from "@/lib/utils";

const YEAR = 60 * 60 * 24 * 365;
const LANGUAGE_NAMES: Record<Locale, string> = { "en-US": "English", "zh-CN": "中文(简体)" };
const DOT_PATHS = Object.entries(REGION_DOTS).map(([region, dots]) => ({ region, d: dotPath(dots) }));

function remember(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
}

export type CountryPickerProps = {
  groups: RegionGroup[];
  names: Record<string, string>;
  current: string;
  locale: Locale;
  returnPath: string;
  copy: Messages["country"];
};

export function CountryPicker({ groups, names, current, locale, returnPath, copy }: CountryPickerProps) {
  const { setCurrency } = useCurrency();
  const startAt = Math.max(0, groups.findIndex((g) => g.codes.includes(current)));
  const [index, setIndex] = React.useState(startAt);
  const [pointed, setPointed] = React.useState<string | null>(null);

  const group = groups[index];
  const frame = frameFor(group.codes);
  const step = (by: number) => setIndex((i) => (i + by + groups.length) % groups.length);

  const leaveIn = (nextLocale: Locale) => {
    remember(LOCALE_COOKIE_NAME, nextLocale);
    window.location.assign(withLocale(returnPath, nextLocale));
  };

  const choose = (code: string) => {
    const market = marketFor(code);
    remember(COUNTRY_COOKIE_NAME, code);
    setCurrency(market.currency);
    leaveIn(market.locale);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="relative overflow-hidden rounded-3xl border bg-card">
        <Ripple className="opacity-30" mainCircleSize={160} numCircles={5} />
        <svg
          viewBox={`-1 -1 ${WORLD_GRID.cols + 1} ${WORLD_GRID.rows + 1}`}
          className="relative block aspect-[8/3] w-full max-sm:aspect-[3/2]"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <g
            className="transition-transform duration-700 ease-out motion-reduce:transition-none"
            style={{ transform: `translate(${frame.x}px, ${frame.y}px) scale(${frame.scale})` }}
          >
            {DOT_PATHS.map(({ region, d }) => (
              <path
                key={region}
                d={d}
                fill="none"
                strokeLinecap="round"
                strokeWidth={0.42}
                className={cn(
                  "transition-[stroke,opacity] duration-700 motion-reduce:transition-none",
                  region === group.region ? "stroke-primary opacity-100" : "stroke-muted-foreground opacity-30",
                )}
              />
            ))}
            {group.codes.map((code) => {
              const point = COUNTRY_POINT[code];
              if (!point) return null;
              const lit = code === pointed || (pointed === null && code === current);
              return (
                <g key={code} transform={`translate(${point[0]} ${point[1]})`}>
                  {lit && (
                    <circle
                      r={2.2 / frame.scale}
                      className="origin-center animate-ping fill-primary/40 [transform-box:fill-box] motion-reduce:animate-none"
                    />
                  )}
                  <circle
                    r={(lit ? 1.5 : 1.1) / frame.scale}
                    className={cn("stroke-background transition-[r]", lit ? "fill-primary" : "fill-foreground")}
                    strokeWidth={0.4 / frame.scale}
                  />
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-full"
          aria-label={copy.previousRegion}
          onClick={() => step(-1)}
          disabled={groups.length < 2}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Button>
        <div className="min-w-0 text-center" aria-live="polite">
          <h2 className="truncate text-xl font-semibold sm:text-2xl">{copy.regions[group.region]}</h2>
          <p className="sr-only">
            {copy.regionOf.replace("{n}", String(index + 1)).replace("{total}", String(groups.length))}
          </p>
          <div className="mt-2 flex justify-center gap-1.5" aria-hidden="true">
            {groups.map((g, i) => (
              <span
                key={g.region}
                className={cn("h-1.5 rounded-full transition-all", i === index ? "w-6 bg-primary" : "w-1.5 bg-muted-foreground/40")}
              />
            ))}
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-full"
          aria-label={copy.nextRegion}
          onClick={() => step(1)}
          disabled={groups.length < 2}
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </Button>
      </div>

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {group.codes.map((code) => {
          const market = marketFor(code);
          const selected = code === current;
          return (
            <li key={code}>
              <button
                type="button"
                onClick={() => choose(code)}
                onPointerEnter={() => setPointed(code)}
                onPointerLeave={() => setPointed(null)}
                onFocus={() => setPointed(code)}
                onBlur={() => setPointed(null)}
                aria-current={selected ? "true" : undefined}
                className={cn(
                  "flex min-h-14 w-full items-center gap-3 rounded-2xl border px-4 py-2 text-left transition-colors hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected && "border-primary bg-accent",
                )}
              >
                <span className="text-2xl leading-none" aria-hidden="true">
                  {flagEmoji(code)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{names[code] ?? code}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {LANGUAGE_NAMES[market.locale]} · {CURRENCY_CONFIG[market.currency].label}
                  </span>
                </span>
                {selected && (
                  <span className="flex shrink-0 items-center gap-1 text-sm text-primary">
                    <Check className="size-4" aria-hidden="true" />
                    {copy.current}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-center gap-2 border-t pt-4 text-sm">
        <span className="text-muted-foreground">{copy.language}</span>
        {(Object.keys(LANGUAGE_NAMES) as Locale[]).map((option) => (
          <Button
            key={option}
            type="button"
            variant={option === locale ? "secondary" : "ghost"}
            size="sm"
            className="min-h-11 rounded-full px-4"
            aria-pressed={option === locale}
            onClick={() => leaveIn(option)}
          >
            {LANGUAGE_NAMES[option]}
          </Button>
        ))}
      </div>
    </div>
  );
}
