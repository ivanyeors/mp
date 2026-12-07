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
  nearestCopy,
  spreadApart,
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
const LANGUAGE_NAMES: Record<Locale, string> = {
  "en-US": "English",
  "zh-CN": "中文(简体)",
};
const DOT_PATHS = Object.entries(REGION_DOTS).map(([region, dots]) => ({
  region,
  d: dotPath(dots),
}));

function remember(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
}

const LOCALES_OFFERED = Object.keys(LANGUAGE_NAMES) as Locale[];
const PILL_GAP = 6;
const OPEN_PILL_ROOM = [
  [-0.9, 0],
  [0.9, 0],
  [-1.5, 0.85],
  [-0.5, 0.85],
  [0.5, 0.85],
  [1.5, 0.85],
];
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

export function CountryPicker({
  title,
  subtitle,
  groups,
  names,
  current,
  locale,
  returnPath,
  copy,
}: CountryPickerProps) {
  const { setCurrency } = useCurrency();
  const startAt = Math.max(
    0,
    groups.findIndex((g) => g.codes.includes(current)),
  );
  const [index, setIndex] = React.useState(startAt);
  const [picked, setPicked] = React.useState<string | null>(current);
  const [zoomAt, setZoomAt] = React.useState<number>(
    ZOOM_STEPS.indexOf(ZOOM_HOME),
  );
  const [pan, setPan] = React.useState(NO_PAN);
  const [drag, setDrag] = React.useState<Drag | null>(null);

  const group = groups[index];
  const frame = frameFor(group.codes);
  const view = viewOf(frame, ZOOM_STEPS[zoomAt], pan);

  const step = (by: number) => {
    setIndex((i) => (i + by + groups.length) % groups.length);
    setPan(NO_PAN);
    setZoomAt(ZOOM_STEPS.indexOf(ZOOM_HOME));
    setPicked(current);
  };

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button")) return;
    const map = e.currentTarget.querySelector("[data-map]");
    if (!map) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      unit: WORLD_GRID.cols / map.getBoundingClientRect().width,
    });
  };

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = (e.clientX - drag.x) * drag.unit;
    const dy = (e.clientY - drag.y) * drag.unit;
    setPan((p) => ({ x: wrapPan(p.x + dx, view.scale), y: p.y + dy }));
    setDrag({ ...drag, x: e.clientX, y: e.clientY });
  };

  const gap = PILL_GAP / view.scale;
  const points = group.codes.flatMap((code) => {
    const point = COUNTRY_POINT[code];
    return point ? [{ code, x: point[0], y: point[1] }] : [];
  });
  const opened = points.find((p) => p.code === picked);
  const held = opened
    ? [
        { ...opened, fixed: true },
        ...OPEN_PILL_ROOM.map(([dx, dy]) => ({
          code: "",
          x: opened.x + dx * gap,
          y: opened.y + dy * gap,
          fixed: true,
        })),
      ]
    : [];
  const pills = spreadApart(
    [...points.filter((p) => p !== opened), ...held],
    gap,
  )
    .filter((p) => p.code)
    .map((p) => ({
      code: p.code,
      x: nearestCopy(p.x * view.scale + view.x, view.scale),
      y: p.y * view.scale + view.y,
    }));

  const choose = (code: string, nextLocale: Locale) => {
    remember(COUNTRY_COOKIE_NAME, code);
    setCurrency(marketFor(code).currency);
    remember(LOCALE_COOKIE_NAME, nextLocale);
    window.location.assign(withLocale(returnPath, nextLocale));
  };

  return (
    <section className="relative isolate flex h-[calc(100svh-5rem)] min-h-[42rem] w-full flex-col overflow-hidden sm:h-[calc(100svh-9rem)]">
      <Ripple
        className="-z-10 opacity-30"
        mainCircleSize={220}
        numCircles={6}
      />
      <div
        className={cn(
          "absolute inset-0 touch-none select-none",
          drag ? "cursor-grabbing" : "cursor-grab",
        )}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
      >
        <div
          data-map
          className="absolute left-1/2 top-[46%] w-[max(100%,90rem)] -translate-x-1/2 -translate-y-1/2"
          style={{ aspectRatio: `${WORLD_GRID.cols} / ${WORLD_GRID.rows}` }}
        >
          <svg
            viewBox={`0 0 ${WORLD_GRID.cols} ${WORLD_GRID.rows}`}
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            <g
              className={cn(
                !drag &&
                  "transition-transform duration-700 ease-out motion-reduce:transition-none",
              )}
              style={{
                transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              }}
            >
              {WORLD_COPIES.map((copy_) => (
                <g
                  key={copy_}
                  transform={`translate(${copy_ * WORLD_GRID.cols} 0)`}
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
                        region === group.region
                          ? "stroke-primary opacity-100"
                          : "stroke-muted-foreground opacity-30",
                      )}
                    />
                  ))}
                </g>
              ))}
            </g>
          </svg>
          {pills.map(({ code, x, y }) => {
            const open = code === picked;
            const market = marketFor(code);
            const shown = code === current ? locale : market.locale;
            return (
              <div
                key={code}
                className={cn(
                  "absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center",
                  open ? "z-20" : "z-10 hover:z-20 focus-within:z-20",
                  !drag &&
                    "transition-[left,top] duration-700 ease-out motion-reduce:transition-none",
                )}
                style={{
                  left: `${(x / WORLD_GRID.cols) * 100}%`,
                  top: `${(y / WORLD_GRID.rows) * 100}%`,
                }}
              >
                <button
                  type="button"
                  onClick={() => setPicked(open ? null : code)}
                  aria-expanded={open}
                  aria-current={code === current ? "true" : undefined}
                  aria-label={names[code] ?? code}
                  className={cn(
                    "group flex h-11 min-w-11 items-center justify-center gap-2 rounded-full border bg-background/90 px-2.5 shadow-sm backdrop-blur transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    code === current && "border-primary",
                    open && "border-primary bg-background px-3.5 shadow-md",
                  )}
                >
                  <span className="text-xl leading-none" aria-hidden="true">
                    {flagEmoji(code)}
                  </span>
                  <span
                    className={cn(
                      "whitespace-nowrap text-sm font-medium",
                      open
                        ? "inline"
                        : "hidden group-hover:inline group-focus-visible:inline",
                    )}
                    aria-hidden="true"
                  >
                    {names[code] ?? code}
                  </span>
                  {code === current && open && (
                    <Check
                      className="size-4 text-primary"
                      aria-label={copy.current}
                    />
                  )}
                </button>
                {open && (
                  <div
                    role="group"
                    aria-label={copy.language}
                    className="absolute top-full mt-1.5 flex items-center gap-1 rounded-full border bg-background p-1 shadow-md"
                  >
                    {LOCALES_OFFERED.map((option) => (
                      <Button
                        key={option}
                        type="button"
                        variant={option === shown ? "secondary" : "ghost"}
                        size="sm"
                        className="min-h-9 whitespace-nowrap rounded-full px-3"
                        onClick={() => choose(code, option)}
                      >
                        {LANGUAGE_NAMES[option]}
                      </Button>
                    ))}
                    <span className="whitespace-nowrap pl-1 pr-2.5 text-xs text-muted-foreground">
                      {CURRENCY_CONFIG[market.currency].label}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <header className="pointer-events-none relative bg-gradient-to-b from-background via-background to-transparent px-4 pb-16 pt-6 text-center sm:pt-10">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {title}
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
          {subtitle}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{copy.dragHint}</p>
      </header>

      <div className="absolute right-3 top-[30%] z-30 flex flex-col gap-2 sm:right-6">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 rounded-full bg-background/80 backdrop-blur"
          aria-label={copy.zoomIn}
          onClick={() =>
            setZoomAt((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))
          }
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

      <div className="pointer-events-none relative mt-auto px-3 pb-24 sm:px-6 [&>*]:pointer-events-auto">
        <div className="mx-auto w-full max-w-md rounded-full border bg-background/85 p-2 shadow-lg backdrop-blur-md">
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
              <h2 className="truncate text-lg font-semibold">
                {copy.regions[group.region]}
              </h2>
              <p className="sr-only">
                {copy.regionOf
                  .replace("{n}", String(index + 1))
                  .replace("{total}", String(groups.length))}
              </p>
              <div
                className="mt-1 flex justify-center gap-1.5"
                aria-hidden="true"
              >
                {groups.map((g, i) => (
                  <span
                    key={g.region}
                    className={cn(
                      "h-1.5 rounded-full transition-all",
                      i === index
                        ? "w-6 bg-primary"
                        : "w-1.5 bg-muted-foreground/40",
                    )}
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
        </div>
      </div>
    </section>
  );
}
