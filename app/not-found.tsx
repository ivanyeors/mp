import DefaultNotFound from "next/dist/client/components/builtin/not-found";

import { SiteDocument } from "@/components/site-document";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";

export default function NotFound() {
  return (
    <SiteDocument locale={DEFAULT_LOCALE}>
      <DefaultNotFound />
    </SiteDocument>
  );
}
