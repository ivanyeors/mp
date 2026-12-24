"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { tellIfLate } from "@/lib/failed-part";
import { persistently } from "@/lib/persistent-load";
import { loadCartButton } from "@/lib/shop/cart-parts";
import { LOGO_SRC } from "@/lib/brand-logo";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ModeToggle } from "@/components/ui/mode-toggle";
import { LanguageToggle } from "@/components/ui/language-toggle";
import { ProfileMenu } from "@/components/auth/profile-menu";
import { useCart } from "@/lib/shop/cart-context";
import { getLocaleOrDefault, stripLocale, withLocale } from "@/lib/i18n/routing";
import { isMarketingRoute } from "@/lib/routing/is-marketing-route";

// This header is in the root layout, so anything it imports statically lands in
// every route's shared bundle — including the Admin Panel, which never shows a
// cart. The popover, its line items and the currency table are worth ~8KB gzip
// there, enough to blow the settings budget. Split them out: both only ever
// render on a storefront route, and the cart is client-only anyway.
const CartButton = dynamic(loadCartButton, { ssr: false });
const loadCurrencySelector = persistently(() =>
  import("@/components/shop/currency-selector").then((m) => m.CurrencySelector),
);
const CurrencySelector = dynamic(loadCurrencySelector, { ssr: false });

export function HomeHeader() {
  const pathname = usePathname() ?? "/";
  const basePathname = stripLocale(pathname);
  // The locale home: a bare "/" is a redirect, and every page links to it.
  const homeHref = withLocale("/", getLocaleOrDefault(pathname));
  const [isCompact, setIsCompact] = React.useState(false);
  const { itemCount } = useCart();

  // Always reachable while shopping; elsewhere it appears only once there is
  // something to go back to, so marketing pages keep an empty icon off-screen.
  const showCart = basePathname.startsWith("/shop") || itemCount > 0;
  // Mount the cart in whichever header is on screen, never both. Every cart
  // popover follows the one shared `isOpen`, so two mounted copies open
  // together, each takes the other's focus for a click outside, and both close
  // in the same frame: clicking the bag on desktop showed nothing at all.
  const showCompactCart = showCart && isCompact;
  const showExpandedCart = showCart && !isCompact;

  React.useEffect(() => {
    // Hysteresis so a 1px overscroll or iOS rubber-band cannot flip the header
    // back and forth: compact once past COMPACT_AT, expand again below EXPAND_AT.
    const COMPACT_AT = 24;
    const EXPAND_AT = 4;
    const onScroll = () => {
      const y = window.scrollY;
      setIsCompact((compact) => (compact ? y > EXPAND_AT : y > COMPACT_AT));
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const marketing = isMarketingRoute(basePathname);
  const showCurrency = basePathname.startsWith("/shop");
  React.useEffect(() => (marketing && showCart ? tellIfLate(loadCartButton) : undefined), [marketing, showCart]);
  React.useEffect(() => (showCurrency ? tellIfLate(loadCurrencySelector) : undefined), [showCurrency]);

  if (!marketing) return null;

  return (
    <>
      {/* Keep compact header explicitly top-anchored so mobile scroll can't drift it. */}
      <div
        aria-hidden={!isCompact}
        className={`fixed left-1/2 top-[var(--mobile-top-clearance)] z-40 w-fit max-w-[calc(100%-0.5rem)] -translate-x-1/2 px-2 py-2 transition-all duration-200 ease-out sm:max-w-full sm:px-4 ${isCompact ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0 pointer-events-none invisible"
          }`}
      >
        {/* Just the logo, which is also the way home: booking and chat live in the
            dock. The pill is white in both themes because the logo is the
            brand's dark blue, the same one as the expanded header; there is no
            light-blue logo for dark backgrounds any more. The cart button is
            pinned to navy for the same reason: on a dark page its theme tokens
            would turn it white on white. Its popover portals to <body> and
            keeps the page theme. */}
        <div className="relative flex max-w-full items-center gap-2 rounded-[35px] border border-[#001736]/10 bg-white px-5 py-1 shadow-[0_8px_24px_-12px_rgba(0,23,54,0.45)]">
          <Link href={homeHref} className="shrink-0" aria-label="Mpillow home">
            <Image
              src={LOGO_SRC}
              unoptimized
              alt="Mpillow"
              width={48}
              height={48}
              className="h-12 w-12 object-contain"
              priority
            />
          </Link>
          {showCompactCart && (
            <CartButton
              className="text-[#001736] hover:bg-[#001736]/5 hover:text-[#001736] dark:hover:bg-[#001736]/5"
              badgeClassName="bg-[#2b69bc] text-white"
            />
          )}
        </div>
      </div>

      {/*
        The expanded header stays in flow (visibility toggled, never unmounted)
        so collapsing does not shorten the document and jolt the page on the
        first pixel of scroll. It is not sticky: the fixed compact pill above
        takes over once the page scrolls, and a sticky bar would sit under the
        status bar in the installed app.
      */}
      <header
        data-slot="home-header-expanded"
        aria-hidden={isCompact}
        className={`relative z-30 border-b bg-background/60 backdrop-blur transition-opacity duration-200 supports-[backdrop-filter]:bg-background/40 ${isCompact ? "pointer-events-none opacity-0" : "opacity-100"
          }`}
      >
        <div
          className={`mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 px-2 py-3 sm:gap-2 sm:px-4 ${isCompact ? "invisible" : ""
            }`}
        >
            <div className="flex min-w-0 items-center justify-start gap-1 sm:gap-2">
              <ProfileMenu />
              {/*
                Shop routes only. It sits with the account button rather than
                with the cart, language and theme toggles: the side columns are
                ~150px each on a phone and the right one is already full, so a
                fourth control there overflows leftwards under the logo.
              */}
              {showCurrency && <CurrencySelector />}
            </div>
            <div className="flex justify-center">
              <Link href={homeHref} className="shrink-0" aria-label="Mpillow home">
                <Image
                  src={LOGO_SRC}
                  unoptimized
                  alt="Mpillow"
                  width={120}
                  height={120}
                  className="h-16 w-16 object-contain sm:h-[120px] sm:w-[120px]"
                  priority
                />
              </Link>
            </div>
            <div className="flex min-w-0 justify-end gap-1 sm:gap-2">
              {showExpandedCart && <CartButton />}
              <LanguageToggle />
              <ModeToggle />
            </div>
          </div>
      </header>
    </>
  );
}

