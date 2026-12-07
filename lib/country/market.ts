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

export type Frame = { x: number; y: number; scale: number };

const PADDING = 9;
const MAX_SCALE = 2.4;

export function frameFor(codes: readonly string[]): Frame {
  const points = codes.map((c) => COUNTRY_POINT[c]).filter((p): p is readonly [number, number] => Boolean(p));
  if (points.length === 0) return { x: 0, y: 0, scale: 1 };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const width = Math.max(...xs) - Math.min(...xs) + PADDING * 2;
  const height = Math.max(...ys) - Math.min(...ys) + PADDING * 2;
  const scale = Math.max(1, Math.min(MAX_SCALE, WORLD_GRID.cols / width, WORLD_GRID.rows / height));
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const clamp = (v: number, size: number) => Math.min(0, Math.max(size - size * scale, size / 2 - v * scale));
  return { x: clamp(cx, WORLD_GRID.cols), y: clamp(cy, WORLD_GRID.rows), scale };
}

export function dotPath(dots: readonly number[]): string {
  let d = "";
  for (let i = 0; i < dots.length; i += 2) d += `M${dots[i]} ${dots[i + 1]}h0`;
  return d;
}
