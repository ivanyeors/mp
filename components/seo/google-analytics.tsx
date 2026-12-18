"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useGaDisabled } from "@/hooks/use-ga-disabled";
import { isNotForCustomers } from "@/lib/routing/site-pages";

type GoogleAnalyticsProps = {
  gtmId?: string;
  gaMeasurementId?: string;
};

export function GoogleAnalytics({ gtmId, gaMeasurementId }: GoogleAnalyticsProps) {
  const staffOnly = isNotForCustomers(usePathname() ?? "/");
  useGaDisabled(gaMeasurementId, staffOnly);
  if (staffOnly) return null;
  return (
    <>
      {gtmId ? (
        <>
          <Script id="gtm" strategy="afterInteractive">{`
            (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
            new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
            j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
            'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
            })(window,document,'script','dataLayer','${gtmId}');
          `}</Script>
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${gtmId}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
              title="GTM"
            />
          </noscript>
        </>
      ) : null}
      {gaMeasurementId ? (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}
            strategy="afterInteractive"
          />
          <Script id="gtag-init" strategy="afterInteractive">{`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${gaMeasurementId}');
          `}</Script>
        </>
      ) : null}
    </>
  );
}
