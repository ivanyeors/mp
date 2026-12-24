'use client';

import * as React from "react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isExploreRoute } from "@/lib/routing/explore-route";
import { isPageBuilderPreviewRoute } from "@/lib/routing/preview-route";
import { isMarketingRoute } from "@/lib/routing/is-marketing-route";
import { openBookAppointment } from "@/lib/book-appointment";
import dynamic from "next/dynamic";
import type { BubbleMenuItem } from "@/components/ui/bubble-menu";
import {
  isAdminPanelDockPath,
  landingAuthPill,
  resolveDockSessionRole,
  type DockSessionRole,
} from "@/lib/auth/dock-chrome";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, stripLocale, withLocale } from "@/lib/i18n/routing";
import { DockFrame } from "@/components/ui/app-dock-frame";
import { watchSession } from "@/lib/supabase/session-watch";
import { hostCervicalNeckSupportSheet } from "@/lib/slide-in-pages/cervical-sheet";
import { openWhenLoaded } from "@/lib/open-when-loaded";
import { persistently } from "@/lib/persistent-load";
import { warmUp } from "@/lib/warm-up";

// The dock is on every page, so whatever is behind a tap loads apart from it:
// the menu once the page has gone quiet, the learn-more sheets once the menu
// that opens them is open. The Admin Panel has its own dock, in its layout.
const loadBasicSheet = persistently(() =>
  import("@/components/slide-in-pages/basic-mpillow-learn-more-slide-in").then((m) => m.BasicMpillowLearnMoreSheet),
);
const loadPremiumSheet = persistently(() =>
  import("@/components/slide-in-pages/premium-learn-more-dialog").then((m) => m.PremiumLearnMoreSheet),
);
const loadMbolsterSheet = persistently(() =>
  import("@/components/slide-in-pages/mbolster-learn-more-slide-in").then((m) => m.MbolsterLearnMoreSheet),
);
const loadCervicalSheet = persistently(() =>
  import("@/components/slide-in-pages/cervical-neck-support").then((m) => m.CervicalNeckSupportSheet),
);
const loadBubbleMenu = persistently(() => import("@/components/ui/bubble-menu").then((m) => m.BubbleMenu));

const BubbleMenu = dynamic(loadBubbleMenu, { ssr: false });
const BasicMpillowLearnMoreSheet = dynamic(loadBasicSheet, { ssr: false });
const PremiumLearnMoreSheet = dynamic(loadPremiumSheet, { ssr: false });
const MbolsterLearnMoreSheet = dynamic(loadMbolsterSheet, { ssr: false });
const CervicalNeckSupportSheet = dynamic(loadCervicalSheet, { ssr: false });

const customiseChoices = [
  { label: "Basic", ariaLabel: "Customise Mpillow Basic", href: "/mp-basic" },
  { label: "Premium", ariaLabel: "Customise Mpillow Premium", href: "/mp-config" },
  { label: "Mbolster", ariaLabel: "Customise Mbolster", href: "/mbolster-config" },
];

type DockMenuKind = "main" | "customise";

const ROTATIONS = [-8, 8, 8, -8, 8, -8, 8, -8];

function dockTextButtonTone(isActive: boolean) {
  return isActive ? "ring-2 ring-inset ring-white/70" : undefined;
}

/** True from the first time `open` is: an overlay mounts then and stays, so that it can animate out. */
function useOpenedOnce(open: boolean) {
  const [opened, setOpened] = React.useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}

export function AppDock() {
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const basePathname = stripLocale(pathname);
  const to = (href: string) => withLocale(href, locale);
  const adminDock = isAdminPanelDockPath(basePathname);
  // Marketing pages float the logo up top (HomeHeader), which is the way home,
  // so the dock drops Home there and takes over booking instead.
  // Account, configurator and Results pages have no logo, so they keep Home.
  const marketing = isMarketingRoute(basePathname);

  const [menuOpen, setMenuOpen] = React.useState(false);
  const [menuKind, setMenuKind] = React.useState<DockMenuKind>("main");
  const toggleMenu = (kind: DockMenuKind) => {
    if (menuOpen && menuKind === kind) return setMenuOpen(false);
    openWhenLoaded([loadBubbleMenu], () => {
      setMenuKind(kind);
      setMenuOpen(true);
    });
  };
  const customiseOpen = menuOpen && menuKind === "customise";
  const mainMenuOpen = menuOpen && menuKind === "main";
  const [role, setRole] = React.useState<DockSessionRole>("guest");

  const [basicOpen, setBasicOpen] = React.useState(false);
  const [premiumOpen, setPremiumOpen] = React.useState(false);
  const [mbolsterOpen, setMbolsterOpen] = React.useState(false);

  const menuMounted = useOpenedOnce(menuOpen);
  const basicMounted = useOpenedOnce(basicOpen);
  const premiumMounted = useOpenedOnce(premiumOpen);
  const mbolsterMounted = useOpenedOnce(mbolsterOpen);
  const [cervicalMounted, setCervicalMounted] = React.useState(false);
  React.useEffect(() => hostCervicalNeckSupportSheet((openOnMount) =>
    openWhenLoaded([loadCervicalSheet], () => {
      openOnMount();
      setCervicalMounted(true);
    }),
  ), []);

  // Dock persists across navigation (root layout). Close any learn-more sheet on
  // route change so booking (pill overlay → /appointments) can't leave a drawer
  // stacked over the destination page — the slice-05 dupe, relocated. Done during
  // render, so the new page never paints with the sheet still open.
  const [sheetPathname, setSheetPathname] = React.useState(pathname);
  if (sheetPathname !== pathname) {
    setSheetPathname(pathname);
    setBasicOpen(false);
    setPremiumOpen(false);
    setMbolsterOpen(false);
  }

  React.useEffect(() => {
    if (adminDock) return;
    return watchSession((supabase) => {
      let cancelled = false;
      let latest = 0;

      const refresh = async () => {
        const seq = ++latest;
        const [{ data }, adminJson, partnerJson] = await Promise.all([
          supabase.auth.getUser(),
          fetch("/api/admin/context")
            .then((r) => r.json() as Promise<{ signedIn?: boolean }>)
            .catch(() => null),
          fetch("/api/partner/context")
            .then((r) => r.json() as Promise<{ isPartner?: boolean }>)
            .catch(() => null),
        ]);
        if (cancelled || seq !== latest) return;
        setRole(
          resolveDockSessionRole(
            Boolean(data.user),
            Boolean(adminJson?.signedIn),
            Boolean(partnerJson?.isPartner),
          ),
        );
      };

      const { data: sub } = supabase.auth.onAuthStateChange(() => {
        void refresh();
      });
      return () => {
        cancelled = true;
        sub.subscription.unsubscribe();
      };
    });
  }, [adminDock]);

  React.useEffect(() => {
    if (!adminDock) warmUp(loadBubbleMenu);
  }, [adminDock]);
  React.useEffect(() => {
    if (mainMenuOpen) void Promise.all([loadBasicSheet(), loadPremiumSheet(), loadMbolsterSheet()]);
  }, [mainMenuOpen]);
  const isMenuActive =
    basePathname === "/settings" ||
    basePathname === "/account" ||
    basePathname === "/account/login" ||
    basePathname === "/shop" ||
    basePathname === "/blog" ||
    basePathname === "/support" ||
    basePathname === "/mp-care";

  const openBasic = React.useCallback(() => {
    setMenuOpen(false);
    openWhenLoaded([loadBasicSheet], () => window.requestAnimationFrame(() => setBasicOpen(true)));
  }, []);
  const openPremium = React.useCallback(() => {
    setMenuOpen(false);
    openWhenLoaded([loadPremiumSheet], () => window.requestAnimationFrame(() => setPremiumOpen(true)));
  }, []);
  const openMbolster = React.useCallback(() => {
    setMenuOpen(false);
    openWhenLoaded([loadMbolsterSheet], () => window.requestAnimationFrame(() => setMbolsterOpen(true)));
  }, []);

  const authPill = landingAuthPill(role);

  const bubbleMenuItems = React.useMemo<BubbleMenuItem[]>(
    () => [
      { label: 'Basic', onClick: openBasic, ariaLabel: 'Basic Mpillow', rotation: ROTATIONS[0] },
      { label: 'Premium', onClick: openPremium, ariaLabel: 'Premium Mpillow', rotation: ROTATIONS[1] },
      { label: 'Mbolster', onClick: openMbolster, ariaLabel: 'Mbolster', rotation: ROTATIONS[2] },
      { label: 'Mpillow Care', href: withLocale('/mp-care', locale), rotation: ROTATIONS[3] },
      { label: 'Shop', href: withLocale('/shop', locale), rotation: ROTATIONS[4] },
      { label: 'Blogs', href: withLocale('/blog', locale), rotation: ROTATIONS[5] },
      { label: 'Support', href: withLocale('/support', locale), rotation: ROTATIONS[6] },
      {
        label: authPill.label,
        href: withLocale(authPill.href, locale),
        rotation: ROTATIONS[7],
      },
    ],
    [locale, openBasic, openPremium, openMbolster, authPill.label, authPill.href],
  );

  const customiseMenuItems: BubbleMenuItem[] = customiseChoices.map((choice, i) => ({
    label: choice.label,
    ariaLabel: choice.ariaLabel,
    href: withLocale(choice.href, locale),
    rotation: i % 2 === 0 ? -8 : 8,
  }));
  const isCustomiseActive = customiseChoices.some((choice) => choice.href === basePathname);

  // Preview mode is the landing page inside the Page Builder: a fixed dock would cover
  // what Staff are reviewing and swallow clicks meant for section selection.
  if (adminDock || isPageBuilderPreviewRoute(basePathname)) return null;
  // The Explore page is one full screen that does not scroll: a dock would sit on its sea.
  if (isExploreRoute(basePathname)) return null;
  return (
    <>
      <DockFrame>
        <div role="toolbar" aria-label="Application dock" className="mx-2 flex items-center pb-3">
          {marketing ? null : (
            <Button asChild size="lg">
              <Link href={to("/")}>Home</Link>
            </Button>
          )}
          <Button
            type="button"
            size="lg"
            onClick={() => toggleMenu("customise")}
            aria-haspopup="menu"
            aria-expanded={customiseOpen}
            className={dockTextButtonTone(isCustomiseActive || customiseOpen)}
          >
            Customise
          </Button>
          {marketing ? (
            <Button type="button" size="lg" onClick={openBookAppointment}>
              Schedule
            </Button>
          ) : null}
          <Button
            type="button"
            size="lg"
            onClick={() => toggleMenu("main")}
            aria-haspopup="menu"
            aria-expanded={mainMenuOpen}
            className={dockTextButtonTone(isMenuActive || mainMenuOpen)}
          >
            Menu
          </Button>
        </div>

        {basicMounted ? <BasicMpillowLearnMoreSheet open={basicOpen} onOpenChange={setBasicOpen} /> : null}
        {premiumMounted ? <PremiumLearnMoreSheet open={premiumOpen} onOpenChange={setPremiumOpen} /> : null}
        {mbolsterMounted ? <MbolsterLearnMoreSheet open={mbolsterOpen} onOpenChange={setMbolsterOpen} /> : null}
        {cervicalMounted ? <CervicalNeckSupportSheet /> : null}
      </DockFrame>

      {menuMounted && (
        <BubbleMenu
          key={menuKind}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          hideChrome
          useFixedPosition
          items={menuKind === "customise" ? customiseMenuItems : bubbleMenuItems}
          menuBg="var(--card)"
          menuContentColor="var(--foreground)"
        />
      )}
    </>
  );
}
