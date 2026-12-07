import { DEFAULT_LOCALE, isSupportedLocale, localeFromSegment, localeSegment, type Locale } from "@/lib/i18n/locales";

function segmentLocale(segment: string | undefined): Locale | null {
  if (!segment) return null;
  return localeFromSegment(segment) ?? (isSupportedLocale(segment) ? segment : null);
}

export function getLocaleFromPathname(pathname: string): Locale | null {
  const seg = pathname.split("/").filter(Boolean)[0];
  return segmentLocale(seg);
}

export function hasLocalePrefix(pathname: string): boolean {
  return getLocaleFromPathname(pathname) !== null;
}

export function stripLocale(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "/";
  if (segmentLocale(parts[0])) {
    const rest = parts.slice(1);
    return rest.length ? `/${rest.join("/")}` : "/";
  }
  return pathname.startsWith("/") ? pathname : `/${pathname}`;
}

export function withLocale(pathname: string, locale: Locale): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const stripped = stripLocale(path);
  const segment = localeSegment(locale);
  return stripped === "/" ? `/${segment}` : `/${segment}${stripped}`;
}

export function getLocaleOrDefault(pathname: string): Locale {
  return getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
}

