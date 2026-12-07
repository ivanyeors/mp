"use client";

import * as React from "react";
import { Check, ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Ripple } from "@/components/ui/shadcn-io/ripple";
import {
  COUNTRY_COOKIE_NAME,
  ZOOM_HOME,
  ZOOM_STEPS,
  dotPath,
  flagEmoji,
  frameFor,
  marketFor,
  viewOf,
  wrapPan,
  type RegionGroup,
} from "@/lib/country/market";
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

const WORLD_COPIES = [-2, -1, 0, 1, 2];
const NO_PAN = { x: 0, y: 0 };

type Drag = { id: number; x: number; y: number; unit: number };

export type CountryPickerProps = {
  title: string;
  subtitle: string;
  groups: RegionGroup[];
  names: Record<string, string>;
  current: string;
  locale: Locale;
  returnPath: string;
  copy: Messages["country"];
};

export function CountryPicker({ title, subtitle, groups, names, current, locale, returnPath, copy }: CountryPickerProps) {
  const { setCurrency } = useCurrency();
  const startAt = Math.max(0, groups.findIndex((g) => g.codes.includes(current)));
  const [index, setIndex] = React.useState(startAt);
  const [pointed, setPointed] = React.useState<string | null>(null);
  const [zoomAt, setZoomAt] = React.useState<number>(ZOOM_STEPS.indexOf(ZOOM_HOME));
  const [pan, setPan] = React.useState(NO_PAN);
  const [drag, setDrag] = React.useState<Drag | null>(null);

  const group = groups[index];
  const frame = frameFor(group.codes);
  const view = viewOf(frame, ZOOM_STEPS[zoomAt], pan);

  const step = (by: number) => {
    setIndex((i) => (i + by + groups.length) % groups.length);
    setPan(NO_PAN);
    setZoomAt(ZOOM_STEPS.indexOf(ZOOM_HOME));
  };

  const startDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      unit: Math.max(WORLD_GRID.cols / box.width, WORLD_GRID.rows / box.height),
    });
  };

  const moveDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = (e.clientX - drag.x) * drag.unit;
    const dy = (e.clientY - drag.y) * drag.unit;
    setPan((p) => ({ x: wrapPan(p.x + dx, view.scale), y: p.y + dy }));
    setDrag({ ...drag, x: e.clientX, y: e.clientY });
  };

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
    <section className="relative isolate flex h-[calc(100svh-5rem)] min-h-[42rem] w-full flex-col overflow-hidden sm:h-[calc(100svh-9rem)]">
      <Ripple className="-z-10 opacity-30" mainCircleSize={220} numCircles={6} />
      <svg
        viewBox={`0 0 ${WORLD_GRID.cols} ${WORLD_GRID.rows}`}
        preserveAspectRatio="xMidYMid meet"
        className={cn(
          "absolute inset-x-0 -top-[30%] bottom-0 -z-10 h-[130%] w-full touch-none select-none sm:-top-[28%] sm:h-[128%]",
          drag ? "cursor-grabbing" : "cursor-grab",
        )}
        aria-hidden="true"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
      >
        <g
          className={cn(!drag && "transition-transform duration-700 ease-out motion-reduce:transition-none")}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          {WORLD_COPIES.map((copy_) => (
            <g key={copy_} transform={`translate(${copy_ * WORLD_GRID.cols} 0)`}>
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
                        r={2.2 / view.scale}
                        className="origin-center animate-ping fill-primary/40 [transform-box:fill-box] motion-reduce:animate-none"
                      />
                    )}
                    <circle
                      r={(lit ? 1.5 : 1.1) / view.scale}
                      className={cn("stroke-background", lit ? "fill-primary" : "fill-foreground")}
                      strokeWidth={0.4 / view.scale}
                    />
                  </g>
                );
              })}
            </g>
          ))}
        </g>
      </svg>

      <header className="pointer-events-none bg-gradient-to-b from-background via-background/95 to-transparent px-4 pb-12 pt-6 text-center sm:pt-10">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">{subtitle}</p>
        <p className="mt-1 text-xs text-muted-foreground">{copy.dragHint}</p>
      </header>

      <div className="absolute right-3 top-[30%] flex flex-col gap-2 sm:right-6">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 rounded-full bg-background/80 backdrop-blur"
          aria-label={copy.zoomIn}
          onClick={() => setZoomAt((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))}
          disabled={zoomAt === ZOOM_STEPS.length - 1}
        >
          <Plus className="size-5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 rounded-full bg-background/80 backdrop-blur"
          aria-label={copy.zoomOut}
          onClick={() => setZoomAt((z) => Math.max(0, z - 1))}
          disabled={zoomAt === 0}
        >
          <Minus className="size-5" aria-hidden="true" />
        </Button>
      </div>

      <div className="mt-auto px-3 pb-24 sm:px-6">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 rounded-3xl border bg-background/85 p-3 shadow-lg backdrop-blur-md sm:gap-4 sm:p-5">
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

          <ul className="grid max-h-[9.25rem] grid-cols-1 gap-2 overflow-y-auto overscroll-contain sm:max-h-[7.5rem] sm:grid-cols-2 lg:grid-cols-3">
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
                      "flex min-h-14 w-full items-center gap-3 rounded-2xl border bg-background px-4 py-2 text-left transition-colors hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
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

          <div className="flex flex-wrap items-center justify-center gap-2 border-t pt-3 text-sm">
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
      </div>
    </section>
  );
}
