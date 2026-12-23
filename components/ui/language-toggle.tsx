"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Globe } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { useMessages } from "@/lib/i18n/messages/client";
import { getLocaleFromPathname, stripLocale, withLocale } from "@/lib/i18n/routing";

const LOCALE_SHORT_LABELS: Record<Locale, string> = {
  "en-US": "EN",
  "zh-CN": "中文",
};

const COUNTRY_PATH = "/country";
const NO_SEARCH = new URLSearchParams();

/**
 * The query string is not known while a page is prerendered, so the saved page
 * holds the same button without it.
 */
export function LanguageToggle() {
  return (
    <Suspense fallback={<ToggleLink search={NO_SEARCH} />}>
      <ToggleLinkWithQuery />
    </Suspense>
  );
}

function ToggleLinkWithQuery() {
  return <ToggleLink search={useSearchParams()} />;
}

function ToggleLink({ search }: { search: Pick<URLSearchParams, "get" | "toString"> }) {
  const pathname = usePathname() ?? "/";
  const query = search.toString();
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const label = useMessages(locale).country.openLabel;
  const here = stripLocale(pathname);
  const from = here === COUNTRY_PATH ? (search.get("from") ?? "/") : query ? `${here}?${query}` : here;

  return (
    <Button asChild variant="outline" size="sm" className="h-8 rounded-full px-3 max-sm:min-w-11">
      <Link href={`${withLocale(COUNTRY_PATH, locale)}?from=${encodeURIComponent(from)}`} aria-label={label} rel="nofollow">
        <Globe className="h-4 w-4 sm:mr-2" aria-hidden="true" />
        <span className="hidden text-sm font-medium sm:inline">{LOCALE_SHORT_LABELS[locale]}</span>
      </Link>
    </Button>
  );
}
