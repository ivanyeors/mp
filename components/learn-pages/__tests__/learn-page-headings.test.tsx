import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import { enUS } from "@/lib/i18n/messages/en-US";
import { zhCN } from "@/lib/i18n/messages/zh-CN";
import { SLIDE_IN_PAGE_KEYS } from "@/lib/slide-in-pages/pages";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { LearnPageSections } = await import("@/components/learn-pages/learn-page-sections");
const { SplitHeroSection } = await import("@/components/product-sections/split-hero-section");
const { ServiceCopyProvider } = await import("@/hooks/use-service-copy");

const h1s = (html: string) => (html.match(/<h1[\s>]/g) ?? []).length;

describe("sub page sections on their own page", () => {
  it.each(SLIDE_IN_PAGE_KEYS)("%s renders outside a popup with no h1 of its own", (page) => {
    const html = renderToString(<LearnPageSections page={page} />);
    expect(html.length).toBeGreaterThan(500);
    expect(h1s(html)).toBe(0);
    expect(html).toContain("<h2");
  });

  it.each(SLIDE_IN_PAGE_KEYS)("%s in Chinese has no h1 either", (page) => {
    const html = renderToString(
      <I18nMessagesProvider locale="zh-CN" messages={zhCN}>
        <LearnPageSections page={page} />
      </I18nMessagesProvider>,
    );
    expect(h1s(html)).toBe(0);
  });

  it("a split hero titles itself with an h2 unless told otherwise", () => {
    const html = renderToString(<SplitHeroSection content={{ title: "Sleep made easy", paragraphs: [] }} />);
    expect(html).toMatch(/<h2[^>]*>Sleep made easy<\/h2>/);
  });

  it("Basic's customise button opens the configurator with Basic chosen", () => {
    const html = renderToString(<LearnPageSections page="basic-mpillow" />);
    expect(html).toContain(enUS.slides.basicMpillow.bottomCustomise);
    expect(html).toMatch(/href="\/en-sg\/mp-basic"/);
  });

  it("Premium's cervical button never links to the shop, where the neck support is not sold", () => {
    const html = renderToString(<LearnPageSections page="premium-mpillow" />);
    expect(html).not.toContain("/shop/cervical-neck-support");
    expect(html).toMatch(/<a[^>]*href="\/en-sg\/mpillow-premium"[^>]*>/);
  });

  it("fills service fees from the server in the first HTML, not the defaults", () => {
    const html = renderToString(
      <ServiceCopyProvider values={{ measurementPremium: "$77", measurementBasic: "$33", readjustmentFee: "$44", homeVisitFee: "$25", freeWindowDays: "21" }}>
        <LearnPageSections page="premium-mpillow" />
      </ServiceCopyProvider>,
    );
    expect(html).toContain("Measurement service: $77 (Premium) · $33 (Basic)");
    expect(html).toContain("21-day readjustment");
    expect(html).not.toMatch(/\{(measurementPremium|measurementBasic|readjustmentFee|homeVisitFee|freeWindowDays)\}/);
  });
});
