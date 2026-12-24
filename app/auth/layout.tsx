import { cookies } from "next/headers";

import { SiteDocument } from "@/components/site-document";
import { DEFAULT_LOCALE, isSupportedLocale, LOCALE_COOKIE_NAME } from "@/lib/i18n/locales";

export default async function UnprefixedLayout({ children }: { children: React.ReactNode }) {
  const remembered = (await cookies()).get(LOCALE_COOKIE_NAME)?.value ?? "";
  return <SiteDocument locale={isSupportedLocale(remembered) ? remembered : DEFAULT_LOCALE}>{children}</SiteDocument>;
}
