export const SUPPORTED_LOCALES = ["en-US", "zh-CN"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en-US";

export const LOCALE_COOKIE_NAME = "mp_lang";

export const LOCALE_HEADER_NAME = "x-mp-locale";

export function isSupportedLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}


export const LOCALE_URL_SEGMENT: Readonly<Record<Locale, string>> = { "en-US": "en-sg", "zh-CN": "zh-sg" };

export const LOCALE_LANG_TAG: Readonly<Record<Locale, string>> = { "en-US": "en-SG", "zh-CN": "zh-SG" };

export function localeSegment(locale: string): string {
  return isSupportedLocale(locale) ? LOCALE_URL_SEGMENT[locale] : locale;
}

export function localeLangTag(locale: string): string {
  return isSupportedLocale(locale) ? LOCALE_LANG_TAG[locale] : locale;
}

export function localeFromSegment(segment: string): Locale | null {
  return SUPPORTED_LOCALES.find((locale) => LOCALE_URL_SEGMENT[locale] === segment) ?? null;
}

export function localeFromAnySegment(segment: string): Locale | null {
  const lowered = segment.toLowerCase();
  return SUPPORTED_LOCALES.find((locale) => LOCALE_URL_SEGMENT[locale] === lowered || locale.toLowerCase() === lowered) ?? null;
}

export function localeFromRequestCookie(req: Request): Locale {
  const match = (req.headers.get("cookie") ?? "").match(
    new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE_NAME}=([^;]+)`),
  );
  const value = match ? decodeURIComponent(match[1]) : "";
  return isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}
