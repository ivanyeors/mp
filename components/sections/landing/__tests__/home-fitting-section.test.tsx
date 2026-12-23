import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { HomeFittingSectionData } from "@/lib/home-fitting/load";
import { DEFAULT_HOME_FITTING_TERMS } from "@/lib/home-fitting/terms";
import type { Locale } from "@/lib/i18n/locales";
import { enUS } from "@/lib/i18n/messages/en-US";
import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import { zhCN } from "@/lib/i18n/messages/zh-CN";
import { selectRenderableSections } from "@/lib/landing-sections";
import type { LandingSection } from "@/lib/types/landing-sections";

const nav = vi.hoisted(() => ({ pathname: "/en-sg" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));

const { LandingSectionsList } = await import("../landing-sections-list");

const DEFAULT_SECTIONS = selectRenderableSections([]);
const row = DEFAULT_SECTIONS.find((s) => s.section_type === "home_fitting")!;

function data(enabled: boolean, terms = {}): HomeFittingSectionData {
  return { enabled, terms: { ...DEFAULT_HOME_FITTING_TERMS, ...terms }, faq: null, serviceCopy: null };
}

function html({
  homeFitting,
  locale = "en-US",
  preview = false,
  section = row,
}: {
  homeFitting?: HomeFittingSectionData;
  locale?: Locale;
  preview?: boolean;
  section?: LandingSection;
}): string {
  const messages = locale === "zh-CN" ? zhCN : enUS;
  nav.pathname = locale === "zh-CN" ? "/zh-sg" : "/en-sg";
  return renderToString(
    <I18nMessagesProvider locale={locale} messages={messages}>
      <LandingSectionsList
        sections={[section]}
        messages={messages}
        locale={locale}
        images={{ landing_home_fitting: "/DSC03705.webp" }}
        prices={{} as never}
        homeFitting={homeFitting}
        preview={preview}
      />
    </I18nMessagesProvider>,
  );
}

describe("home fitting on the home page", () => {
  it("sits right after Pick your Mpillow in the seed layout", () => {
    const pick = DEFAULT_SECTIONS.findIndex((s) => s.section_type === "pick_your_mpillow");
    expect(DEFAULT_SECTIONS[pick + 1]).toMatchObject({ section_type: "home_fitting", slug: "home-fitting" });
    expect(DEFAULT_SECTIONS.map((s) => s.position)).toEqual(DEFAULT_SECTIONS.map((_, i) => i));
  });

  it("leaves nothing behind while home visits are off, not even its anchor", () => {
    expect(html({ homeFitting: data(false) })).toBe("");
    expect(html({})).toBe("");
  });

  it("shows Staff the section with a note while home visits are off", () => {
    const out = html({ homeFitting: data(false), preview: true });
    expect(out).toContain("Your Mpillow, customised at home");
    expect(out).toContain("until home visits are turned on in Settings → Appointments");
  });

  it("drops the note once home visits are on", () => {
    const out = html({ homeFitting: data(true), preview: true });
    expect(out).toContain('data-section="home-fitting"');
    expect(out).not.toContain("turned on in Settings");
  });

  it("says no call-out fee, and never $0, at fee 0", () => {
    const out = html({ homeFitting: data(true, { fee: 0 }) });
    expect(out).toContain("No call-out fee.");
    expect(out).not.toMatch(/\$0/);
    expect(html({ homeFitting: data(true, { fee: 0 }), locale: "zh-CN" })).toContain("不收上门费。");
  });

  it("states the amount when a fee is charged", () => {
    const out = html({ homeFitting: data(true, { fee: 80 }) });
    expect(out).toContain("Home visit fee $80, paid in person at your visit.");
    expect(out).not.toContain("No call-out fee");
  });

  it("takes the visit length from Settings", () => {
    expect(html({ homeFitting: data(true, { visitMinutes: 75 }) })).toContain("Allow about 75 minutes.");
  });

  it.each([["en-US", "en-sg"], ["zh-CN", "zh-sg"]] as const)("points both buttons where they go (%s)", (locale, segment) => {
    const out = html({ homeFitting: data(true), locale });
    expect(out).toContain(`href="/${segment}/home-fitting"`);
    expect(out).toContain(`href="/${segment}/appointments?type=customisation&amp;visit=home"`);
  });

  it("shows Staff's own title, description, image and alt", () => {
    const content = { title: "Own title", description: "Own words", image: "/fillings.webp", alt: "Own alt" };
    const out = html({ homeFitting: data(true), section: { ...row, content } });
    for (const text of ["Own title", "Own words", "fillings.webp", 'alt="Own alt"']) expect(out).toContain(text);
  });
});
