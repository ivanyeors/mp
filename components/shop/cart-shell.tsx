"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { OPEN_WITHIN_MS } from "@/lib/open-when-loaded";
import { isMarketingRoute } from "@/lib/routing/is-marketing-route";
import { cartCanShow } from "@/lib/shop/cart-parts";
import { useCart } from "@/lib/shop/cart-context";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, stripLocale, withLocale } from "@/lib/i18n/routing";
import { useIsMobile } from "@/hooks/use-mobile";

export function CartShell() {
  const isMobile = useIsMobile();
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const basePath = stripLocale(pathname);
  const { isOpen, toggleCart } = useCart();

  useEffect(() => {
    if (!isOpen) return;
    if (!isMobile) {
      if (!isMarketingRoute(basePath) || cartCanShow()) return;
      const tooLate = window.setTimeout(() => {
        if (!cartCanShow()) toggleCart(false);
      }, OPEN_WITHIN_MS);
      return () => window.clearTimeout(tooLate);
    }
    if (basePath === "/shop/cart") {
      toggleCart(false);
      return;
    }
    router.push(withLocale("/shop/cart", locale));
    toggleCart(false);
  }, [isMobile, isOpen, router, locale, toggleCart, basePath]);

  return null;
}
