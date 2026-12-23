import type { Metadata } from "next";
import { cookies } from "next/headers";

import { CountryPicker } from "@/components/country/country-picker";
import { safeNextPath } from "@/lib/auth/post-auth-redirect";
import { COUNTRY_COOKIE_NAME, HOME_COUNTRY, isCountryCode, regionGroups } from "@/lib/country/market";
import { DEFAULT_LOCALE, isSupportedLocale, localeLangTag, type Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { localeUrl } from "@/lib/seo/locale-url";
import { deliveryCountries } from "@/lib/shipping/countries";
import { isSelfCollect } from "@/lib/shipping/self-collect";
import { readShippingMethods } from "@/lib/shop/shipping-methods";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ from?: string }>;
};

const localeOf = (lang: string): Locale => (isSupportedLocale(lang) ? lang : DEFAULT_LOCALE);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  const copy = getMessages(locale).country;
  return {
    title: copy.title,
    description: copy.subtitle,
    robots: { index: false, follow: true },
    alternates: { canonical: localeUrl(locale, "/country") },
  };
}

async function countriesWeDeliverTo(): Promise<string[]> {
  try {
    const methods = (await readShippingMethods(false, null)).filter((m) => !isSelfCollect(m));
    return deliveryCountries(methods);
  } catch {
    return [HOME_COUNTRY];
  }
}

export default async function CountryPage({ params, searchParams }: Props) {
  const locale = localeOf((await params).lang);
  const copy = getMessages(locale).country;
  const remembered = (await cookies()).get(COUNTRY_COOKIE_NAME)?.value;
  const groups = regionGroups(await countriesWeDeliverTo());
  const regionNames = new Intl.DisplayNames([localeLangTag(locale)], { type: "region" });
  const names = Object.fromEntries(groups.flatMap((g) => g.codes).map((code) => [code, regionNames.of(code) ?? code]));

  return (
    <main>
      <CountryPicker
        title={copy.title}
        subtitle={copy.subtitle}
        groups={groups}
        names={names}
        current={isCountryCode(remembered) ? remembered.toUpperCase() : HOME_COUNTRY}
        locale={locale}
        returnPath={safeNextPath((await searchParams).from, "/")}
        copy={copy}
      />
    </main>
  );
}
