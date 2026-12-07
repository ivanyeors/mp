import { REGIONS, findCountry, type Region } from "@/lib/shipping/countries";
import { COUNTRY_POINT, WORLD_GRID } from "@/lib/geo/world-dots";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { BASE_CURRENCY, type SupportedCurrency } from "@/lib/i18n/currencies";

export const COUNTRY_COOKIE_NAME = "mp_country";
export const HOME_COUNTRY = "SG";

const LOCALE_BY_COUNTRY: Record<string, Locale> = { CN: "zh-CN" };
const CURRENCY_BY_COUNTRY: Record<string, SupportedCurrency> = { SG: "SGD", MY: "MYR", CN: "CNY" };
const ELSEWHERE_CURRENCY: SupportedCurrency = "USD";

export type Market = { locale: Locale; currency: SupportedCurrency };

export function marketFor(code: string): Market {
  const country = code.trim().toUpperCase();
  return {
    locale: LOCALE_BY_COUNTRY[country] ?? DEFAULT_LOCALE,
    currency: CURRENCY_BY_COUNTRY[country] ?? (country === HOME_COUNTRY ? BASE_CURRENCY : ELSEWHERE_CURRENCY),
  };
}

export function isCountryCode(value: string | null | undefined): value is string {
  return Boolean(value && findCountry(value));
}

export function flagEmoji(code: string): string {
  return [...code.toUpperCase()].map((c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join("");
}

export type RegionGroup = { region: Region; codes: string[] };

export function regionGroups(codes: readonly string[]): RegionGroup[] {
  const known = [...new Set(codes.map((c) => c.trim().toUpperCase()))].filter((c) => findCountry(c));
  const withHome = known.includes(HOME_COUNTRY) ? known : [HOME_COUNTRY, ...known];
  return REGIONS.map(({ key }) => ({
    region: key,
    codes: withHome.filter((c) => findCountry(c)?.region === key),
  })).filter((g) => g.codes.length > 0);
}

export type Frame = { cx: number; cy: number; scale: number };

const PADDING = 9;
const MAX_SCALE = 2.4;
const WORLD: Frame = { cx: WORLD_GRID.cols / 2, cy: WORLD_GRID.rows / 2, scale: 1 };

export function frameFor(codes: readonly string[]): Frame {
  const points = codes.map((c) => COUNTRY_POINT[c]).filter((p): p is readonly [number, number] => Boolean(p));
  if (points.length === 0) return WORLD;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const width = Math.max(...xs) - Math.min(...xs) + PADDING * 2;
  const height = Math.max(...ys) - Math.min(...ys) + PADDING * 2;
  return {
    cx: (Math.max(...xs) + Math.min(...xs)) / 2,
    cy: (Math.max(...ys) + Math.min(...ys)) / 2,
    scale: Math.max(1, Math.min(MAX_SCALE, WORLD_GRID.cols / width, WORLD_GRID.rows / height)),
  };
}

export const ZOOM_STEPS = [0.6, 1, 1.6, 2.5, 4] as const;
export const ZOOM_HOME = 1;

export type View = { x: number; y: number; scale: number };

export function viewOf(frame: Frame, zoom: number, pan: { x: number; y: number }): View {
  const scale = frame.scale * zoom;
  return { x: WORLD_GRID.cols / 2 - frame.cx * scale + pan.x, y: WORLD_GRID.rows / 2 - frame.cy * scale + pan.y, scale };
}

export function wrapPan(x: number, scale: number): number {
  const world = WORLD_GRID.cols * scale;
  return x - Math.round(x / world) * world;
}

export function dotPath(dots: readonly number[]): string {
  let d = "";
  for (let i = 0; i < dots.length; i += 2) d += `M${dots[i]} ${dots[i + 1]}h0`;
  return d;
}

export type Placed = { code: string; x: number; y: number; fixed?: boolean };

const SPREAD_PASSES = 40;

export function spreadApart(points: readonly Placed[], gap: number): Placed[] {
  const out = points.map((p) => ({ ...p }));
  for (let pass = 0; pass < SPREAD_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const dx = out[j].x - out[i].x;
        const dy = out[j].y - out[i].y;
        const distance = Math.hypot(dx, dy);
        if (distance >= gap) continue;
        if (out[i].fixed && out[j].fixed) continue;
        const ux = distance === 0 ? 1 : dx / distance;
        const uy = distance === 0 ? 0 : dy / distance;
        const short = gap - distance;
        const first = out[i].fixed ? 0 : out[j].fixed ? short : short / 2;
        out[i].x -= ux * first;
        out[i].y -= uy * first;
        out[j].x += ux * (short - first);
        out[j].y += uy * (short - first);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}

export function nearestCopy(x: number, scale: number): number {
  const world = WORLD_GRID.cols * scale;
  return x - Math.round((x - WORLD_GRID.cols / 2) / world) * world;
}
