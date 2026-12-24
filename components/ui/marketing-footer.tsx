"use client";

import Image from "next/image";
import { LOGO_IMAGE, LOGO_SRC } from "@/lib/brand-logo";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { Facebook, Instagram, Linkedin, MapPin, Youtube } from "lucide-react";

import { FooterSignUp } from "@/components/auth/footer-sign-up";
import { TikTokIcon } from "@/components/tiktok/tiktok-icon";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, stripLocale, withLocale } from "@/lib/i18n/routing";
import { isMarketingRoute } from "@/lib/routing/is-marketing-route";
import { LEARN_PAGE_META, learnPagePath, publicLearnPageKeys } from "@/lib/seo/learn-pages";
import { SHOWROOM_ADDRESS, mapPlatform, mapUrl } from "@/lib/showroom";

const FOOTER_LINKS = [
  { label: "Our partners", href: "/our-partners" },
  { label: "Blog", href: "/blog" },
  // The guides are linked from one blog post each otherwise.
  { label: "Neck pain guide", href: "/guides/neck-pain" },
  { label: "Cervical pillow guide", href: "/guides/cervical-pillow" },
  { label: "Custom pillow guide", href: "/guides/custom-pillow" },
  { label: "Privacy policy", href: "/privacy-policy" },
  { label: "Returns & warranty", href: "/shipping-refund-policies" },
  { label: "Terms of service", href: "/terms-of-service" },
  { label: "Points", href: "/points" },
  { label: "Contact us", href: "/support" },
  { label: "FAQ", href: "/faq" },
] as const;

const SOCIAL_LINKS = [
  {
    label: "Follow on Facebook",
    href: "https://www.facebook.com/thempillow",
    Icon: Facebook,
  },
  {
    label: "Follow on Instagram",
    href: "https://www.instagram.com/thempillow/",
    Icon: Instagram,
  },
  {
    label: "Follow on YouTube",
    href: "https://www.youtube.com/channel/UCgwq2h5BygQmCAXHRzLJHrQ",
    Icon: Youtube,
  },
  {
    label: "Follow on TikTok",
    href: "https://www.tiktok.com/@thempillow",
    Icon: TikTokIcon,
  },
  {
    label: "Follow on LinkedIn",
    href: "https://www.linkedin.com/company/mellowlife/",
    Icon: Linkedin,
  },
] as const;

function openShowroomInPhoneMaps(event: MouseEvent<HTMLAnchorElement>) {
  const platform = mapPlatform(navigator.userAgent, navigator.maxTouchPoints);
  if (platform === "desktop") return;
  event.preventDefault();
  window.location.href = mapUrl(platform);
}

export function MarketingFooter({ googlePlaceId, homeVisitsOn = false }: { googlePlaceId?: string; homeVisitsOn?: boolean }) {
  const pathname = usePathname() ?? "/";
  const basePathname = stripLocale(pathname);

  if (!isMarketingRoute(basePathname)) return null;

  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const to = (href: string) => withLocale(href, locale);
  const year = new Date().getFullYear();
  const links = [
    ...publicLearnPageKeys({ homeVisitsOn }).map((key) => ({ label: LEARN_PAGE_META[key][locale].crumb, href: learnPagePath(key) })),
    ...FOOTER_LINKS,
  ];

  return (
    <footer className="w-full border-t border-border bg-muted/40 pb-[var(--mobile-bottom-clearance)] md:pb-0">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 md:py-16">
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
            <div className="max-w-md space-y-5">
              {/* The brand's dark-blue logo in both themes, straight on the
                  footer: there is no light-blue logo for dark mode. */}
              <Link href={to("/")} aria-label="Mpillow home" className="inline-flex">
                <Image
                  src={LOGO_SRC}
                  {...LOGO_IMAGE}
                  alt="Mpillow"
                  width={80}
                  height={80}
                  className="h-16 w-16 object-contain"
                />
              </Link>
              <ul className="flex flex-wrap gap-2" role="list">
                {SOCIAL_LINKS.map(({ label, href, Icon }) => (
                  <li key={href}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      className="inline-flex h-10 w-10 max-md:h-11 max-md:w-11 items-center justify-center rounded-full border border-border/60 text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
                    >
                      <Icon className="h-5 w-5" />
                    </a>
                  </li>
                ))}
              </ul>
              <address className="not-italic">
                <a
                  href={mapUrl("desktop", googlePlaceId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={openShowroomInPhoneMaps}
                  aria-label={`Open ${SHOWROOM_ADDRESS} in maps`}
                  className="-mx-2 inline-flex min-h-11 items-start gap-2 rounded-md px-2 py-2.5 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground hover:underline hover:underline-offset-4 focus-visible:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-0 md:py-1"
                >
                  <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{SHOWROOM_ADDRESS}</span>
                </a>
              </address>
            </div>

            {/* The sign-up is the Customer sign-in (PRD-campaign-audiences slice 03).
                Empty for someone signed in, so the box collapses. */}
            <div className="w-full empty:hidden md:max-w-sm">
              <FooterSignUp locale={locale} returnTo={pathname} />
            </div>
          </div>

          <nav aria-label="Footer" className="space-y-3">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Footer menu
            </p>
            <ul className="flex flex-wrap gap-2" role="list">
              {links.map(({ label, href }) => (
                <li key={href}>
                  <Button
                    asChild
                    variant="secondary"
                    className="h-11 w-fit rounded-full border-0 px-4 text-sm font-normal shadow-none"
                  >
                    <Link href={to(href)}>{label}</Link>
                  </Button>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <Separator className="my-8" />

        <p className="text-sm text-muted-foreground">
          &copy; {year} Mellow Life Pte Ltd. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
