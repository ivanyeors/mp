import { figtree } from "@/app/fonts";
import { ThemeProvider } from "@/components/theme-provider";
import { CartProvider } from "@/lib/shop/cart-context";
import { CurrencyProvider } from "@/lib/shop/currency-context";
import { CartShell } from "@/components/shop/cart-shell";
import { AppDock } from "@/components/ui/app-dock";
import { HomeHeader } from "@/components/ui/home-header";
import { MarketingFooter } from "@/components/ui/marketing-footer";
import { SignUpNoticeToast } from "@/components/auth/sign-up-notice";
import { SonnerProvider } from "@/components/ui/sonner-provider";
import { FollowedLinks } from "@/components/followed-links";
import { RouteScope } from "@/components/route-scope";
import { ApiRequestTracker } from "@/components/api-request-tracker";
import { DropOffQuestionMount } from "@/components/analytics/drop-off-question-mount";
import { JourneyTracker } from "@/components/analytics/journey-tracker";
import { AnalyticsNoticeBar } from "@/components/analytics/analytics-notice-bar";
import { TopLoadingBar } from "@/components/ui/top-loading-bar";
import { BookAppointmentOverlay } from "@/components/slide-in-pages/book-appointment-overlay";
import { SlideInContentProvider } from "@/components/slide-in-pages/slide-in-content";
import { SupportChatRoot } from "@/components/support/support-chat-root";
import { TikTokPipProvider } from "@/components/tiktok/tiktok-pip-provider";
import { GoogleAnalytics } from "@/components/seo/google-analytics";
import { Haptics } from "@/components/haptics";
import { RegisterSW } from "@/components/register-sw";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { loadHomeVisitOffer } from "@/lib/appointments/home-visit-offer";
import { getPublishedSlideInRows } from "@/lib/slide-in-pages/store";
import { localeLangTag, type Locale } from "@/lib/i18n/locales";

export async function SiteDocument({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const isProd = process.env.NODE_ENV === "production";
  const [slideInRows, homeVisits] = await Promise.all([getPublishedSlideInRows(), loadHomeVisitOffer()]);

  return (
    <html lang={localeLangTag(locale)} className={figtree.variable} suppressHydrationWarning>
      <body
        className="antialiased"
      >
        {isProd ? (
          <GoogleAnalytics
            gtmId={process.env.NEXT_PUBLIC_GTM_ID}
            gaMeasurementId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}
          />
        ) : null}
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <Haptics />
          <RegisterSW />
          <ApiRequestTracker />
          <JourneyTracker />
          <AnalyticsNoticeBar />
          <TopLoadingBar />
          <SlideInContentProvider rows={slideInRows}>
            <CurrencyProvider>
              <CartProvider>
                <TikTokPipProvider>
                  <FollowedLinks>
                    <HomeHeader />
                    <RouteScope>{children}</RouteScope>
                    <MarketingFooter googlePlaceId={process.env.GOOGLE_PLACE_ID} homeVisitsOn={homeVisits.enabled} />
                    <BookAppointmentOverlay homeVisits={homeVisits.enabled} />
                    <AppDock />
                    <CartShell />
                    <SupportChatRoot />
                  </FollowedLinks>
                </TikTokPipProvider>
              </CartProvider>
            </CurrencyProvider>
          </SlideInContentProvider>
          <DropOffQuestionMount />
          <SonnerProvider />
          <SignUpNoticeToast />
        </ThemeProvider>
        {isProd ? <SpeedInsights /> : null}
      </body>
    </html>
  );
}
