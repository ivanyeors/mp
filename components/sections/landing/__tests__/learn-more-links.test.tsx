import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import { enUS } from "@/lib/i18n/messages/en-US";
import { zhCN } from "@/lib/i18n/messages/zh-CN";
import type { Messages } from "@/lib/i18n/messages/types";
import type { Locale } from "@/lib/i18n/locales";
import { DEFAULT_HOME_FITTING_TERMS } from "@/lib/home-fitting/terms";
import { SLIDE_IN_PAGE_KEYS, SLIDE_IN_PAGES } from "@/lib/slide-in-pages/pages";
import type { LandingSection, SectionType } from "@/lib/types/landing-sections";

const nav = vi.hoisted(() => ({ pathname: "/en-sg" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));

const { PickMpillowSection } = await import("../pick-mpillow-section");
const { ProductCardSection } = await import("../product-card-section");
const { TextImageSection } = await import("../text-image-section");
const { HomeFittingSection } = await import("../home-fitting-section");
const { NeckPainsSection } = await import("../neck-pains-section");

function section(slug: string, section_type: string): LandingSection {
  return {
    id: slug,
    slug,
    section_type: section_type as SectionType,
    position: 0,
    visible: true,
    content: {},
    created_at: "",
    updated_at: "",
  };
}

const images = new Proxy({} as Record<string, string>, { get: () => "/sample.jpg" });
const MESSAGES: Record<Locale, Messages> = { "en-US": enUS, "zh-CN": zhCN };
const SEGMENT: Record<Locale, string> = { "en-US": "en-sg", "zh-CN": "zh-sg" };

function landingHtml(locale: Locale): string {
  nav.pathname = `/${SEGMENT[locale]}`;
  const m = MESSAGES[locale];
  return renderToString(
    <I18nMessagesProvider locale={locale} messages={m}>
      <PickMpillowSection
        section={section("pick-your-mpillow", "pick_your_mpillow")}
        messages={m}
        locale={locale}
        images={images}
        prices={{ basicXsFromPrice: "$1", premiumXsFromPrice: "$2" }}
      />
      <HomeFittingSection
        section={section("home-fitting", "home_fitting")}
        messages={m}
        locale={locale}
        images={images}
        homeFitting={{ enabled: true, terms: DEFAULT_HOME_FITTING_TERMS, faq: null, serviceCopy: null }}
      />
      <ProductCardSection
        section={section("mbolster", "product_card")}
        messages={m}
        locale={locale}
        images={images}
        prices={{ bolsterFromPrice: "$3" }}
      />
      <TextImageSection section={section("size-matters", "text_image")} messages={m} locale={locale} images={images} />
      <TextImageSection section={section("ambassadors", "text_image")} messages={m} locale={locale} images={images} />
      <NeckPainsSection section={section("neck-pains", "neck_pains")} messages={m} images={images} />
    </I18nMessagesProvider>,
  );
}

describe("the landing page's server HTML", () => {
  it.each(["en-US", "zh-CN"] as const)("links to every Learn more page (%s)", (locale) => {
    const html = landingHtml(locale);
    for (const key of SLIDE_IN_PAGE_KEYS) {
      expect(html).toMatch(new RegExp(`<a [^>]*href="/${SEGMENT[locale]}${SLIDE_IN_PAGES[key].path}"`));
    }
  });

  it("names each link for where it goes", () => {
    const html = landingHtml("en-US");
    for (const name of ["Mpillow Basic", "Mpillow Premium", "Mbolster", "Cervical Neck Support", "pillow size", "ambassadors", "home fitting"]) {
      expect(html).toMatch(new RegExp(`<span class="sr-only -left-\\[10000px\\]">[^<]*${name}[^<]*</span>`));
    }
  });
});
