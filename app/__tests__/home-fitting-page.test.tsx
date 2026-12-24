import { renderToReadableStream } from "react-dom/server.edge";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import { PAGE_FAQ_DEFAULTS } from "@/lib/page-faq/defaults";
import type { FaqPageSet } from "@/lib/page-faq/types";

const h = vi.hoisted(() => ({ pathname: "", loadHomeVisitOffer: vi.fn(), loadHomeVisitFee: vi.fn(), getPageFaq: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  usePathname: () => h.pathname,
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));
vi.mock("@/lib/appointments/home-visit-offer", () => ({ loadHomeVisitOffer: h.loadHomeVisitOffer }));
vi.mock("@/lib/pricing/service-prices", async (original) => ({
  ...(await original<object>()),
  readHomeVisitFee: h.loadHomeVisitFee,
}));
vi.mock("@/lib/page-faq", () => ({ getPageFaq: h.getPageFaq }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/pricing/service-copy", async (original) => {
  const actual = await original<typeof import("@/lib/pricing/service-copy")>();
  return { ...actual, loadServiceCopyValues: async () => actual.DEFAULT_SERVICE_COPY_VALUES };
});

const { default: HomeFittingPage, generateMetadata } = await import("@/app/[lang]/home-fitting/page");

const defaults = PAGE_FAQ_DEFAULTS.find((d) => d.surfaceKey === "home-fitting")!;
const faq = {
  title: "",
  titles: defaults.titles,
  items: defaults.items.map((item) => ({ id: item.slug, slug: item.slug, content: item.content, question: "", answer: "" })),
} as unknown as FaqPageSet;

const props = (lang: string) => ({ params: Promise.resolve({ lang }) });
async function pageHtml(lang: Locale = "en-US"): Promise<string> {
  h.pathname = `/${lang === "zh-CN" ? "zh-sg" : "en-sg"}/home-fitting`;
  const stream = await renderToReadableStream(
    <I18nMessagesProvider locale={lang} messages={getMessages(lang)}>
      {await HomeFittingPage(props(lang))}
    </I18nMessagesProvider>,
  );
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}

describe("/home-fitting", () => {
  beforeEach(() => {
    h.loadHomeVisitOffer.mockResolvedValue({ enabled: true, visitMinutes: 90, extraPersonMinutes: 30, leadDays: 2 });
    h.loadHomeVisitFee.mockResolvedValue(0);
    h.getPageFaq.mockResolvedValue(faq);
  });

  it("is not found while home visits are off", async () => {
    h.loadHomeVisitOffer.mockResolvedValue({ enabled: false, visitMinutes: 90, extraPersonMinutes: 30, leadDays: 2 });
    await expect(HomeFittingPage(props("en-US"))).rejects.toThrow("NOT_FOUND");
    await expect(generateMetadata(props("en-US"))).rejects.toThrow("NOT_FOUND");
  });

  it.each([["en-US", "en-sg", "The fitting comes to you", "Who comes to my home?"], ["zh-CN", "zh-sg", "把定制服务带到你家", "谁会上门？"]] as const)(
    "renders its sections, FAQ and booking link (%s)",
    async (lang, segment, hero, question) => {
      const html = await pageHtml(lang);
      expect(html).toContain(hero);
      expect(html).toContain(question);
      expect(html).toContain(`href="/${segment}/appointments?type=customisation&amp;visit=home"`);
      expect(html).not.toMatch(/\{\w+\}/);
    },
  );

  it("promises no call-out fee, and never $0, at fee 0", async () => {
    const html = await pageHtml();
    expect(html).toContain("There&#x27;s no call-out fee, and nothing is charged when you book.");
    expect(html).not.toMatch(/\$0\b/);
  });

  it("states the amount when a fee is charged", async () => {
    h.loadHomeVisitFee.mockResolvedValue(80);
    const html = await pageHtml();
    expect(html).toContain("The home visit fee is $80. You pay it online when you book, and that confirms your visit.");
    expect(html).not.toContain("no call-out fee");
    expect(html).not.toContain("paid in person at your visit");
  });

  it("still renders when the FAQ cannot be read", async () => {
    h.getPageFaq.mockRejectedValue(new Error("down"));
    expect(await pageHtml()).toContain("The fitting comes to you");
  });
});
