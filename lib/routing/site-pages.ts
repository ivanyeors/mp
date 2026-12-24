import { stripLocale } from "@/lib/i18n/routing";

export const SITE_PAGES = [
  "/",
  "/account",
  "/account/addresses",
  "/account/bookings",
  "/account/login",
  "/account/orders",
  "/account/orders/[orderNumber]",
  "/account/results",
  "/account/welcome",
  "/ambassadors",
  "/appointments",
  "/appointments/confirmed",
  "/appointments/home-visit/confirmed",
  "/articles",
  "/blog",
  "/blog/[slug]",
  "/bolster",
  "/country",
  "/explore",
  "/faq",
  "/guides/[topic]",
  "/guides/pillow-size",
  "/home-fitting",
  "/mbolster-config",
  "/mp-basic",
  "/mp-care",
  "/mp-config",
  "/mp-maker",
  "/mpillow-basic",
  "/mpillow-premium",
  "/our-partners",
  "/partner",
  "/partner/apply",
  "/partner/settings",
  "/pay/[token]",
  "/points",
  "/privacy-policy",
  "/results",
  "/results/[id]",
  "/shipping-refund-policies",
  "/shop",
  "/shop/[slug]",
  "/shop/cart",
  "/shop/checkout",
  "/shop/checkout/confirmation",
  "/support",
  "/terms-of-service",
  "/unsubscribe",
] as const;

export const NOT_FOR_CUSTOMERS = ["/settings", "/page-builder-preview", "/sunburst-demo"] as const;

const segments = (path: string) => path.split("/").filter(Boolean);
const PATTERNS = SITE_PAGES.map(segments);

export function isSitePage(pathname: string): boolean {
  const parts = segments(stripLocale(pathname));
  return PATTERNS.some((p) => p.length === parts.length && p.every((s, i) => (s.startsWith("[") && s.endsWith("]")) || s === parts[i]));
}

const SITE_SECTIONS: ReadonlySet<string> = new Set([...SITE_PAGES, ...NOT_FOR_CUSTOMERS].map((path) => segments(path)[0]).filter(Boolean));

export function isSiteSection(firstSegment: string): boolean {
  return SITE_SECTIONS.has(firstSegment);
}

export function isNotForCustomers(pathname: string): boolean {
  const path = stripLocale(pathname);
  return NOT_FOR_CUSTOMERS.some((n) => path === n || path.startsWith(`${n}/`));
}
