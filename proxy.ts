import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { classifyCrawler, recordCrawlerHit } from "@/lib/analytics/ai-crawlers";
import { isCrossSiteWrite } from "@/lib/auth/cross-site";
import { blogSlugFate } from "@/lib/blog-redirects";
import { recordCampaignClick, stripClickToken } from "@/lib/email-campaigns/click";
import { FONT_STACK } from "@/lib/font-stack";
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  LOCALE_COOKIE_NAME,
  localeFromAnySegment,
  localeFromSegment,
  localeLangTag,
  localeSegment,
  type Locale,
} from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { INDEXNOW_KEY_PATH, indexNowKeyFilePath } from "@/lib/seo/indexnow";
import { isPerRequestRoute, perRequestRoute } from "@/lib/routing/search-param-pages";
import { isNotForCustomers, isSitePage, isSiteSection } from "@/lib/routing/site-pages";
import { shopifyRedirect, shopifyRedirectUrl } from "@/lib/shopify-redirects";
import { getSiteOrigin, MOVED_HOSTS, OUR_HOSTS } from "@/lib/site-url";
import { refreshSupabaseSession } from "@/lib/supabase/middleware";
import { supabaseAdmin } from "@/lib/supabase/server";

const CURRENCY_COOKIE = "mp_currency";
const LEGACY_SETTINGS_SESSION_COOKIE = "mp_settings_session";

function clearLegacySettingsSession(request: NextRequest, response: NextResponse) {
  if (request.cookies.get(LEGACY_SETTINGS_SESSION_COOKIE)) {
    response.cookies.set(LEGACY_SETTINGS_SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  }
}

function detectCurrencyFromAcceptLanguage(headerValue: string): string | null {
  const lowered = headerValue.toLowerCase();
  if (lowered.includes("zh")) return "CNY";
  if (lowered.includes("ms") || lowered.includes("my")) return "MYR";
  return null;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function blogGoneResponse(locale: Locale): NextResponse {
  const blog = withLocale("/blog", locale);
  const html = `<!doctype html><html lang="${localeLangTag(locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>This article has been removed | Mpillow</title></head><body style="font-family:${FONT_STACK};max-width:36rem;margin:15vh auto;padding:0 1rem;line-height:1.5"><h1>This article has been removed</h1><p>It is no longer part of the Mpillow blog.</p><p><a href="${blog}">Browse the blog</a></p></body></html>`;
  return new NextResponse(html, { status: 410, headers: { "content-type": "text/html; charset=utf-8" } });
}

const RETIRED_PAGES: Readonly<Record<string, string>> = {
  "/shop/cervical-neck-support": "/mpillow-premium",
};

function canonicalOrigin(): URL | null {
  try {
    const url = new URL(getSiteOrigin());
    return OUR_HOSTS.has(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

function redirectFor(url: URL, status: number): NextResponse {
  const res = NextResponse.redirect(url, status);
  res.headers.set("Cache-Control", "max-age=3600");
  return res;
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl;

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    if (isCrossSiteWrite(request, pathname)) {
      return NextResponse.json({ error: "Cross-site request refused" }, { status: 403 });
    }
    return NextResponse.next();
  }

  const crawler = classifyCrawler(request.headers.get("user-agent"));
  if (crawler && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    event.waitUntil(recordCrawlerHit(supabaseAdmin(), crawler, pathname));
  }

  // ponytail: a key starting with "auth" skips the proxy (the matcher excludes /auth*); keys are generated hex
  if (pathname === indexNowKeyFilePath()) {
    return NextResponse.rewrite(new URL(INDEXNOW_KEY_PATH, request.url));
  }

  const host = (request.headers.get("host") ?? request.nextUrl.host).split(":")[0].toLowerCase();
  const canonical = canonicalOrigin();
  const ours = canonical !== null && OUR_HOSTS.has(host);
  const origin = ours ? canonical.origin : request.nextUrl.origin;

  const legacy = shopifyRedirect(pathname);
  if (legacy?.status === 410) return new NextResponse("Gone", { status: 410 });
  if (legacy) {
    return redirectFor(shopifyRedirectUrl(legacy.to, origin, request.nextUrl.searchParams), legacy.status);
  }

  const passesThrough =
    pathname.startsWith("/_next") ||
    pathname.startsWith("/auth") ||
    pathname === "/dev" ||
    pathname.startsWith("/dev/") ||
    pathname.startsWith("/r/") ||
    pathname === "/favicon.ico" ||
    pathname === "/manifest.webmanifest" ||
    pathname.includes(".");
  const movedHost = ours && MOVED_HOSTS.has(host) && host !== canonical.hostname;
  const readOnly = request.method === "GET" || request.method === "HEAD";

  if (passesThrough) {
    if (movedHost) return redirectFor(new URL(pathname + request.nextUrl.search, canonical.origin), readOnly ? 301 : 308);
    return NextResponse.next();
  }

  const clicked = stripClickToken(request.nextUrl);
  if (clicked) {
    if (request.method === "GET" && !crawler && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      event.waitUntil(recordCampaignClick(supabaseAdmin(), clicked.token));
    }
    const res = NextResponse.redirect(clicked.cleanUrl, 302);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  }

  const [first = "", ...rest] = pathname.split("/").filter(Boolean);
  const pathLocale = localeFromSegment(first);
  const namedLocale = pathLocale ?? localeFromAnySegment(first);
  const cookieLocale = request.cookies.get(LOCALE_COOKIE_NAME)?.value ?? "";
  const unprefixed = namedLocale === null && (first === "" || isSiteSection(first));
  const visitorLocale: Locale = isSupportedLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;

  let publicPath = pathname;
  if (namedLocale && !pathLocale) publicPath = `/${[localeSegment(namedLocale), ...rest].join("/")}`;
  if (unprefixed) publicPath = withLocale(pathname, visitorLocale);
  const retiredTo = RETIRED_PAGES[`/${(namedLocale ? rest : [first, ...rest]).join("/").toLowerCase()}`];
  if (retiredTo) publicPath = withLocale(retiredTo, namedLocale ?? visitorLocale);
  const blogFate = namedLocale && rest.length === 2 && rest[0] === "blog" ? blogSlugFate(safeDecode(rest[1])) : null;
  if (namedLocale && blogFate?.kind === "gone") return blogGoneResponse(namedLocale);
  if (namedLocale && blogFate?.kind === "merged") publicPath = withLocale(`/blog/${blogFate.into}`, namedLocale);

  if (movedHost || publicPath !== pathname) {
    const dest = new URL(publicPath + request.nextUrl.search, ours ? canonical.origin : request.nextUrl.origin);
    if (unprefixed && visitorLocale !== DEFAULT_LOCALE) {
      const res = NextResponse.redirect(dest, 307);
      res.headers.set("Cache-Control", "no-store");
      return res;
    }
    const res = redirectFor(dest, readOnly ? 301 : 308);
    if (unprefixed) res.headers.set("Cache-Control", "no-store");
    return res;
  }

  const internal = request.nextUrl.clone();
  const pagePath = `/${(pathLocale ? rest : [first, ...rest]).join("/")}`;
  const known = (isSitePage(pagePath) && !isPerRequestRoute(pagePath)) || isNotForCustomers(pagePath);
  const internalPath = known ? (perRequestRoute(pagePath, request.nextUrl.searchParams) ?? pagePath) : "/404";
  internal.pathname = `/${pathLocale ?? DEFAULT_LOCALE}${internalPath === "/" ? "" : internalPath}`;
  const res = NextResponse.rewrite(internal);
  if (host.endsWith(".vercel.app")) res.headers.set("X-Robots-Tag", "noindex");

  if (pathLocale) {
    // ponytail: proxy redirects beat stale static caches for moved settings routes
    if (pathname.endsWith("/settings/integrations/easyship")) {
      const url = request.nextUrl.clone();
      url.pathname = pathname.replace("/settings/integrations/easyship", "/settings/shipping/couriers");
      return NextResponse.redirect(url, 308);
    }
    if (pathname.endsWith("/settings/analytics/company")) {
      const url = request.nextUrl.clone();
      url.pathname = pathname.replace("/settings/analytics/company", "/settings/company/agents");
      return NextResponse.redirect(url, 308);
    }
    if (pathname.endsWith("/settings/categories")) {
      const url = request.nextUrl.clone();
      url.pathname = pathname.replace("/settings/categories", "/settings/products");
      return NextResponse.redirect(url, 308);
    }

    clearLegacySettingsSession(request, res);
    const existing = request.cookies.get(LOCALE_COOKIE_NAME)?.value;
    if (existing !== pathLocale) {
      res.cookies.set(LOCALE_COOKIE_NAME, pathLocale, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
    }
    if (!request.cookies.get(CURRENCY_COOKIE)?.value) {
      const acceptLang = request.headers.get("accept-language") ?? "";
      const detectedCurrency = detectCurrencyFromAcceptLanguage(acceptLang);
      if (detectedCurrency) {
        res.cookies.set(CURRENCY_COOKIE, detectedCurrency, {
          path: "/",
          maxAge: 60 * 60 * 24 * 365,
          sameSite: "lax",
        });
      }
    }
    await refreshSupabaseSession(request, res);
  }

  return res;
}

export const config = {
  matcher: [
    "/((?!_next|auth|dev/|favicon.ico|manifest.webmanifest).*)",
  ],
};

